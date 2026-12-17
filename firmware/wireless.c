#include "wifi_local.h"
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include "cmsis_os2.h"
#include "wifi_hotspot.h"
#include "lwip/netifapi.h"
#include "lwip/sockets.h"
#include "web_assets.h"

#ifndef VOICE_TOKEN
#define VOICE_TOKEN ""
#endif

/* 跨文件调用 motor_test.c 暴露的控车接口（持续控车 / 定时段启动与查进度 / 急停通知） */
extern int CarSetWheels(int left, int right, int fast);
extern int CarTimedStart(int left, int right, unsigned ms);
extern int CarTimedProgress(void);
extern void CarWifiStop(void);

/* 单会话“借钥匙”仲裁状态（防止手机、语音板、电脑同时抢车） */
static int fastMode;                            /* 0=普通模式(60%)，1=急速模式(100%) */
static unsigned owner, serialNo, lastSeq, refreshed;
/* owner: 当前持有钥匙的会话号(0=空闲); serialNo: 递增发号器; lastSeq: 上包序号(防旧包乱序); refreshed: 上次活跃时刻 */
static bool timedSession, segmentDone;          /* 定时段会话标志与当前段完成状态 */

#define VOICE_STOP_ID 24u       /* 语音“停车”固定 ID，最高优先级 */
#define VOICE_TASK_TTL_SECONDS 2u /* 信箱消息 2 秒过期 */
#define VOICE_MAILBOX 4u        /* 4 格环形语音信箱 */

/* 车端“语音邮箱”：小车热点 IP 固定 192.168.4.1，充当手持板和电脑之间的固定中转信箱 */
static struct {
    unsigned id;
    unsigned event;
    uint32_t at;
} voiceQueue[VOICE_MAILBOX];
static unsigned voiceHead, voiceCount, voiceLastEvent, voiceLastId;
static uint32_t voiceLastPoll;  /* 记录电脑最后一次来取信(GET /tasks/next)的时刻 */

/* 电脑 2 秒内来取过信就判定网关在线（供语音观察台状态灯显示） */
static bool voice_polling(uint32_t now)
{
    return voiceLastPoll != 0 && now - voiceLastPoll < osKernelGetTickFreq() * 2;
}

static bool voice_has_stop(void)
{
    for (unsigned i = 0; i < voiceCount; ++i) {
        if (voiceQueue[(voiceHead + i) % VOICE_MAILBOX].id == VOICE_STOP_ID) {
            return true;
        }
    }
    return false;
}

/* 清空语音任务队列 */
static void voice_flush(void)
{
    voiceHead = 0;
    voiceCount = 0;
}

/* 网络发包，循环发送保证全部字节发完 */
static int write_all(int fd, const void *data, unsigned len)
{
    const char *p = data;
    while (len) {
        int n = send(fd,p,len,0);
        if (n <= 0) return -1;
        p += n; len -= (unsigned)n;
    }
    return 0;
}

static void reply(int fd,const char *status,const char *type,const void *body,unsigned size)
{
    char head[320];
    int n=snprintf(head,sizeof(head),"HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %u\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        status,type,size);
    if(n<=0 || (unsigned)n>=sizeof(head)) return;
    if(size<=sizeof(head)-(unsigned)n) {
        memcpy(head+n,body,size);
        write_all(fd,head,(unsigned)n+size);
    } else if(!write_all(fd,head,(unsigned)n)) write_all(fd,body,size);
}

/* 过期语音任务：超过 VOICE_TASK_TTL_SECONDS(2秒) 没被取走的任务就丢掉 */
static void expire_voice_tasks(uint32_t now)
{
    uint32_t ttl = osKernelGetTickFreq() * VOICE_TASK_TTL_SECONDS;
    while (voiceCount && now - voiceQueue[voiceHead].at >= ttl) {
        voiceHead = (voiceHead + 1) % VOICE_MAILBOX;
        --voiceCount;
    }
}

/* 全系统唯一的无线控车仲裁入口（由 handle() 底部 else 分支调用）：
 * 持续模式：arm 借钥匙 -> drive 带钥匙+递增序号发轮速 -> stop 还钥匙
 * 定时模式：arm -> timed 跑指定毫秒 -> progress 查进度/续命 -> stop */
static void control(int fd,const char *cmd)
{
    unsigned now=osKernelGetTickCount(), token, seq, ms;
    int l,r,used=0,ok=1;
    char result[96]="{}";
    expire_voice_tasks(now);
    /* 通信层会话超时（被动检查）：持续模式 600ms、定时模式 2s；超时没收钥匙 owner=0 方便新设备接管；
     * 与电机层 700ms 独立看门狗一内一外互补 */
    unsigned ttl = timedSession ? osKernelGetTickFreq()*2 : osKernelGetTickFreq()*6/10;
    if(owner && (unsigned)(now-refreshed)>=ttl) {
        owner=0; CarWifiStop();
    }
    if(!strcmp(cmd,"status")) {
        snprintf(result,sizeof(result),"{\"version\":\"v12\",\"voice\":\"v13\",\"timed\":1,\"busy\":%s}",owner?"true":"false");
    } else if(!strcmp(cmd,"stop")) {
        /* 正常松手/急停：归还钥匙并通知电机线程停车 */
        owner=0; CarWifiStop();
    } else if((!strcmp(cmd,"arm") || !strcmp(cmd,"arm-fast")) && !owner && !voice_has_stop()) {
        /* 借钥匙：当前无人占用(!owner)且没有待取走的语音急停(!voice_has_stop)才发新会话号 */
        if(!++serialNo) ++serialNo;
        fastMode=!strcmp(cmd,"arm-fast"); owner=serialNo; lastSeq=0; refreshed=now;
        timedSession=false; segmentDone=false;
        snprintf(result,sizeof(result),"{\"session\":\"%u\",\"timed\":1}",owner);
    } else if(owner && !fastMode && (!lastSeq || (timedSession && segmentDone)) &&
              sscanf(cmd,"timed %9u %9u %3d %3d %5u%n",&token,&seq,&l,&r,&ms,&used)==5 &&
              used && !cmd[used] && token==owner && seq==lastSeq+1 &&
              !CarTimedStart(l,r,ms)) {
        /* 定时段模式：启动一段固定毫秒的运动（供 3DGS 导航/语音短动作使用） */
        timedSession=true; segmentDone=false; lastSeq=seq; refreshed=now;
        snprintf(result,sizeof(result),"{\"seq\":%u,\"state\":\"running\"}",seq);
    } else if(owner && timedSession &&
              sscanf(cmd,"progress %9u %9u%n",&token,&seq,&used)==2 &&
              used && !cmd[used] && token==owner && seq==lastSeq) {
        /* 定时段心跳与进度查询：调 CarTimedProgress() 喂狗并返回 running/done */
        int state=CarTimedProgress();
        if(state<0) {
            owner=0; ok=0;
            snprintf(result,sizeof(result),"{\"code\":\"segment_interrupted\"}");
        } else {
            refreshed=now; segmentDone=state==1;
            snprintf(result,sizeof(result),"{\"seq\":%u,\"state\":\"%s\"}",seq,segmentDone?"done":"running");
        }
    } else if(!timedSession && sscanf(cmd,"drive %9u %9u %3d %3d%n",&token,&seq,&l,&r,&used)==4 &&
              used && !cmd[used] && owner && token==owner && seq>lastSeq &&
              l>=-30 && l<=30 && r>=-30 && r<=30 && !CarSetWheels(l,r,fastMode)) {
        /* 持续驾驶过 4 关：钥匙匹配 + 序号递增(防乱序旧包) + 轮速在[-30,30] + 写入 CarSetWheels 成功 */
        lastSeq=seq; refreshed=now;
    } else {
        /* 被别人占着(busy) / 有未取停车(stop_pending) / 参数错：统一拒掉返回 409 */
        ok=0;
        const char *code = voice_has_stop() ? "stop_pending" : (owner ? "busy" : "rejected");
        snprintf(result,sizeof(result),"{\"error\":\"Release controls and retry\",\"code\":\"%s\"}",code);
    }
    reply(fd,ok?"200 OK":"409 Conflict","application/json",result,strlen(result));
}

static void no_content(int fd)
{
    const char response[] = "HTTP/1.1 204 No Content\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
    write_all(fd, response, sizeof(response) - 1);
}

/* 解析手持语音板发来的 JSON body，提取 command_id 和 event_id 字段，返回 true 表示解析成功 */
static bool voice_fields(const char *body, unsigned *id, unsigned *event)
{
    const char whitespace[] = " \t\r\n";
    const char key[] = "\"command_id\"";
    const char eventKey[] = "\"event_id\"";
    body += strspn(body, whitespace);
    if (*body++ != '{') return false;
    body += strspn(body, whitespace);
    if (strncmp(body, key, sizeof(key) - 1) != 0) return false;
    body += sizeof(key) - 1;
    body += strspn(body, whitespace);
    if (*body++ != ':') return false;
    body += strspn(body, whitespace);
    if (*body < '1' || *body > '9') return false;

    unsigned value = 0;
    while (*body >= '0' && *body <= '9') {
        value = value * 10u + (unsigned)(*body++ - '0');
        if (value > 255) return false;
    }
    *id = value;
    *event = 0;
    body += strspn(body, whitespace);
    if (*body == ',') {
        ++body;
        body += strspn(body, whitespace);
        if (strncmp(body, eventKey, sizeof(eventKey) - 1) != 0) return false;
        body += sizeof(eventKey) - 1;
        body += strspn(body, whitespace);
        if (*body++ != ':') return false;
        body += strspn(body, whitespace);
        if (*body < '0' || *body > '9') return false;
        unsigned sequence = 0;
        while (*body >= '0' && *body <= '9') {
            sequence = sequence * 10u + (unsigned)(*body++ - '0');
            if (sequence > 0xFFFFFFu) return false;
        }
        *event = sequence;
        body += strspn(body, whitespace);
    }
    if (*body++ != '}') return false;
    return body[strspn(body, whitespace)] == '\0';
}

/* 手持语音板投信入队：200=成功入队或去重忽略；400=ID无效；409=信箱里还有待取走的停车指令 */
static void accept_voice_task(int fd, unsigned id, unsigned event)
{
    if (!id) {
        reply(fd, "400 Bad Request", "application/json", "{}", 2);
        return;
    }
    uint32_t now = osKernelGetTickCount();
    expire_voice_tasks(now);
    /* 停车命令(ID=24)优先级最高：不等电脑来取，车端当场断控急停并清空前面排队口令 */
    if (id == VOICE_STOP_ID) {
        owner = 0;
        CarWifiStop();
        voice_flush();
    } else if (voice_has_stop()) {
        /* 邮箱里还有未取走的停车命令时，拦截新语音返回 409 防止误启动 */
        reply(fd, "409 Conflict", "application/json", "{}", 2);
        return;
    }
    /* 如果和上次事件号一致，当作重复提交，返回 200 且不再入队 */
    if (event && event == voiceLastEvent) {
        const char result[] = "{\"queued\":0,\"duplicate\":1}";
        reply(fd, "200 OK", "application/json", result, sizeof(result) - 1);
        return;
    }
    if (event) {
        voiceLastEvent = event;
    }
    /* 如果队列已满，丢掉最早的任务腾出空间 */
    if (voiceCount == VOICE_MAILBOX) {
        voiceHead = (voiceHead + 1) % VOICE_MAILBOX;
        --voiceCount;
    }
    /* 将新任务加入环形队列 */
    unsigned slot = (voiceHead + voiceCount) % VOICE_MAILBOX;
    voiceQueue[slot].id = id;
    voiceQueue[slot].event = event;
    voiceQueue[slot].at = now;
    ++voiceCount;
    voiceLastId = id;

    char result[72];
    snprintf(result, sizeof(result), "{\"queued\":%u,\"polling\":%s}",
             voiceCount, voice_polling(now) ? "true" : "false");
    reply(fd, "200 OK", "application/json", result, strlen(result));
}

/* 取走队列中最早的语音任务（电脑每 ~100ms 轮询调用）：200=取走一条，204=队列为空 */
static void take_voice_task(int fd)
{
    uint32_t now = osKernelGetTickCount();
    voiceLastPoll = now; /* 记录最后一次电脑轮询时间 */
    expire_voice_tasks(now);
    if (!voiceCount) {
        no_content(fd);
        return;
    }
    unsigned id = voiceQueue[voiceHead].id;
    unsigned event = voiceQueue[voiceHead].event;
    voiceHead = (voiceHead + 1) % VOICE_MAILBOX;
    --voiceCount;

    char result[64];
    snprintf(result, sizeof(result), "{\"command_id\":%u,\"event_id\":%u}", id, event);
    reply(fd, "200 OK", "application/json", result, strlen(result));
}

static void voice_status(int fd)
{
    uint32_t now = osKernelGetTickCount();
    expire_voice_tasks(now);
    char result[112];
    snprintf(result, sizeof(result),
             "{\"version\":\"v13\",\"queue\":%u,\"polling\":%s,\"owner\":%s,\"last_id\":%u}",
             voiceCount, voice_polling(now) ? "true" : "false",
             owner ? "true" : "false", voiceLastId);
    reply(fd, "200 OK", "application/json", result, strlen(result));
}

/* HTTP 请求“前台总机”：分发内置网页 + 4 条业务接口（控车 / 投语音 / 取语音 / 查状态） */
static void handle(int fd)
{
    char buf[2304]; int n=0;
    char *end=NULL;
    while(n<(int)sizeof(buf)-1) {
        int k=recv(fd,buf+n,sizeof(buf)-1-n,0);
        if(k<=0)return;
        n+=k; buf[n]=0;
        if((end=strstr(buf,"\r\n\r\n"))!=NULL)break;
    }
    if(!end)return;
    /* 先给 4 种业务接口贴布尔标签，后面分 4 个出口派发 */
    int isControl = !strncmp(buf, "POST /control HTTP/", 19);
    int isVoice = !strncmp(buf, "POST /voice/command HTTP/", 25);
    int isTake = !strncmp(buf, "GET /tasks/next HTTP/", 21);
    int isVoiceStatus = !strncmp(buf, "GET /voice/status HTTP/", 23);

    /* 向连接端发送 html（免装 App 核心：直接把 web_assets.h 里烧进芯片的网页数组回给浏览器） */
    if(!strncmp(buf,"GET / HTTP/",11))reply(fd,"200 OK","text/html; charset=utf-8",page,sizeof(page));
    else if(!strncmp(buf,"GET /style.css HTTP/",20))reply(fd,"200 OK","text/css",style,sizeof(style));
    else if(!strncmp(buf,"GET /app.js HTTP/",17))reply(fd,"200 OK","application/javascript",script,sizeof(script));
    /* 出口 1：语音观察台查询邮箱状态 */
    else if(isVoiceStatus) voice_status(fd);
    else if(isControl || isVoice || isTake) {
        int length=-1,allowed=0,isJson=0;
        /* HTTP 头解析（核对 X-Car-Control: 1 防误触、可选 X-Voice-Token 鉴权、包体长度） */
        int tokenOk = VOICE_TOKEN[0] == '\0';
        char *body=end+4;
        for(char *line=strstr(buf,"\r\n")+2;line<end;) {
            char *next=strstr(line,"\r\n"); if(!next)return;
            *next=0;
            if(!strncasecmp(line,"Content-Length:",15)) {
                char *lengthEnd;
                long value = strtol(line + 15, &lengthEnd, 10);
                length = value >= 1 && value <= 95 && !lengthEnd[strspn(lengthEnd, " \t")]
                         ? (int)value : -1;
            }
            if(!strcasecmp(line,"X-Car-Control: 1"))allowed=1;
            if(!strncasecmp(line,"X-Voice-Token:",14)) {
                const char *value = line + 14;
                value += strspn(value, " \t");
                tokenOk = !strcmp(value, VOICE_TOKEN);
            }
            if(!strncasecmp(line,"Content-Type:",13)) {
                const char *type = line + 13;
                type += strspn(type, " \t");
                isJson = !strncasecmp(type, "application/json", 16) &&
                         (type[16] == '\0' || type[16] == ';' || type[16] == ' ');
            }
            line=next+2;
        }

        /* 出口 2：电脑 voice_gateway.py 每 ~100ms 轮询来取走车端信箱里的语音任务 */
        if (isTake) {
            if (allowed) take_voice_task(fd);
            else reply(fd, "403 Forbidden", "application/json", "{}", 2);
            return;
        }
        if (isVoice && !tokenOk) {
            reply(fd, "403 Forbidden", "application/json", "{}", 2);
            return;
        }
        if (isControl && !allowed) return;
        if ((isVoice && !isJson) || length < 1 || body - buf + length >= (int)sizeof(buf)) {
            if (isVoice) accept_voice_task(fd, 0, 0);
            return;
        }
        while(n<body-buf+length){
            int k=recv(fd,buf+n,body-buf+length-n,0);if(k<=0)return;n+=k;
        }
        body[length]=0;

        /* 出口 3 & 4：处理语音命令或控制命令（前面 isTake 已 return，这里非 isVoice 即 isControl） */
        if (isVoice) {
            unsigned id = 0, event = 0;
            if (memchr(body, '\0', length) || !voice_fields(body, &id, &event)) {
                id = 0;
            }
            accept_voice_task(fd, id, event);
        } else {
            if (memchr(body, '\0', length)) { reply(fd,"400 Bad Request","application/json","{}",2); return; }
            control(fd,body);
        }
    } else {
        const char missing[]="HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        write_all(fd,missing,sizeof(missing)-1);
    }
}

/* Wi-Fi 服务线程（由 CarInit -> CarWifiStart 拉起）：负责开热点、分 IP、监听 80 端口接客 */
static void WirelessTask(void *arg)
{
    (void)arg;
    osDelay(2*osKernelGetTickFreq());

    /* 1. 配置并开启 2.4G Wi-Fi 热点（名称 BearPi-Car） */
    HotspotConfig cfg = {
        .ssid = "BearPi-Car",
        .preSharedKey = CAR_AP_PASSWORD,
        .securityType = WIFI_SEC_TYPE_PSK,
        .band = HOTSPOT_BAND_TYPE_2G,
        .channelNum = 6
    };
    if (SetHotspotConfig(&cfg) != WIFI_SUCCESS || EnableHotspot() != WIFI_SUCCESS) goto fail;

    /* 2. 等待热点网卡 ap0 就绪（最多等 3 秒） */
    struct netif *net = NULL;
    for (int i = 0; i < 30 && !net; i++) {
        net = netifapi_netif_find("ap0");
        if (!net) osDelay(osKernelGetTickFreq() / 10);
    }

    /* 3. 设置小车固定 IP(192.168.4.1)，并启动 DHCP 服务器给连进来的手机/电脑/语音板自动分配 IP */
    ip4_addr_t ip, mask;
    IP4_ADDR(&ip, 192, 168, 4, 1);
    IP4_ADDR(&mask, 255, 255, 255, 0);
    if (!net ||
        netifapi_netif_set_addr(net, &ip, &mask, &ip) != ERR_OK ||
        netifapi_dhcps_start(net, NULL, 0) != ERR_OK) {
        goto fail;
    }

    /* 4. 创建 TCP Socket，绑定 192.168.4.1:80 端口开始监听 HTTP 请求 */
    int server = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(80);
    addr.sin_addr.s_addr = ip.addr;
    if (server < 0) goto fail;
    if (bind(server, (struct sockaddr *)&addr, sizeof(addr)) || listen(server, 5)) {
        closesocket(server);
        goto fail;
    }

    printf("[CAR] AP READY BearPi-Car http://192.168.4.1/\r\n");
    printf("[CAR] VOICE MAILBOX READY\r\n");

    /* 5. 死循环接客：接收连接 -> 设 350ms 收发超时防卡死 -> 交给 handle() 处理 -> 关连接 */
    for (;;) {
        int fd = accept(server, NULL, NULL);
        if (fd < 0) { osDelay(1); continue; }
        struct timeval timeout = {0, 350000};
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
        handle(fd);
        closesocket(fd);
    }
fail:
    printf("[CAR] AP setup failed\r\n");
}

/* 由 motor_test.c 的 CarInit() 调用，创建 10KB 栈空间的 Wi-Fi 线程 */
void CarWifiStart(void)
{
    osThreadAttr_t attr={0};attr.name="CarWifi";attr.stack_size=10240;attr.priority=osPriorityNormal;
    if(!osThreadNew(WirelessTask,NULL,&attr))printf("[CAR] AP thread failed\r\n");
}
