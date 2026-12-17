#include <stdio.h>
#include <unistd.h>
#include "ohos_init.h"
#include "cmsis_os2.h"
#include "wifiiot_gpio.h"
#include "wifiiot_gpio_ex.h"
#include "wifiiot_pwm.h"
#include "hi_at.h"

/* Fixed wiring: DIR1=IO10, PWM1=IO7, PWM2=IO8, DIR2=IO12.
 * AT+CAR=<0..6> on existing USB debug UART0; no competing UART reader.
 * No automatic motion. AT+CAR tests run at most 500 ms.
 */
/* 线程共享状态区：Wi-Fi/串口线程负责往里写，MotorTask 电机线程每 10ms 负责读 */
static osMutexId_t g_lock;       /* 互斥锁，防两个线程同时改下面变量打架 */
static char g_request;           /* 一次性纸条：'s'=立刻急停，'1'~'6'=串口单次点动，0=无 */
static int g_busy;               /* 点动占用标志：1=正在执行 500ms 点动测试，拦截其他控制 */
static int g_ready;              /* 就绪开关：硬件初始化完且无故障才置 1，为 0 时拒绝一切控车 */
static char g_drive;             /* 持续驾驶开关：0=停，'j'=无线/摇杆调速，'3'~'a'=串口按键 */
static int joy_l, joy_r;         /* 目标左右轮速（带正负号，绝对值 0~100 对应 PWM 占空比） */
static unsigned int g_drive_tick;/* 喂狗时间戳：记录最近一次收到合法指令的时刻 */
/* 车端定时段执行状态（供 3DGS 导航/语音短动作使用）：由 g_lock 保护，只有电机线程能标记完成 */
enum { IDLE, PENDING_START, MOVING_TIMED, TIMED_DONE };
static int g_timed;
static unsigned g_duration, g_started;

/* 固件层 700ms 看门狗判定：osKernelGetTickFreq() 是 1 秒滴答数，整数 *7/10 代替小数 *0.7 避免浮点开销 */
static int DriveExpired(unsigned now)
{
    return (unsigned)(now - g_drive_tick) >= osKernelGetTickFreq() * 7 / 10;
}

/* 底层硬件急停（static 私有，只允许 MotorTask 调用，不让 Wi-Fi 线程直接碰引脚）
 * 两步组合拳：先关 PWM 脉冲，再把 GPIO7/8 切回普通输出强行拉低（否则急速 100% 纯高电平时停不住） */
static unsigned int Stop(void)
{
    unsigned int error = 0;
    PwmStop(WIFI_IOT_PWM_PORT_PWM0);
    PwmStop(WIFI_IOT_PWM_PORT_PWM1);
    error |= GpioSetOutputVal(WIFI_IOT_GPIO_IDX_7, WIFI_IOT_GPIO_VALUE0);
    error |= GpioSetOutputVal(WIFI_IOT_GPIO_IDX_8, WIFI_IOT_GPIO_VALUE0);
    error |= IoSetFunc(WIFI_IOT_IO_NAME_GPIO_7, WIFI_IOT_IO_FUNC_GPIO_7_GPIO);
    error |= IoSetFunc(WIFI_IOT_IO_NAME_GPIO_8, WIFI_IOT_IO_FUNC_GPIO_8_GPIO);
    error |= GpioSetDir(WIFI_IOT_GPIO_IDX_7, WIFI_IOT_GPIO_DIR_OUT);
    error |= GpioSetDir(WIFI_IOT_GPIO_IDX_8, WIFI_IOT_GPIO_DIR_OUT);
    return error;
}

/* 7/8 forward arcs; 9/a rearward arcs. Left/right refer to travel side. */
static int LeftForward(char cmd)
{
    return cmd == '4' || cmd == '6' || cmd == '7' || cmd == '8';
}
static int RightForward(char cmd)
{
    return cmd == '4' || cmd == '5' || cmd == '7' || cmd == '8';
}
static int Reverses(char before, char after)
{
    return before && after && (LeftForward(before) != LeftForward(after) ||
                               RightForward(before) != RightForward(after));
}

/* 实车底盘电机接线方向与原文档相反，这里用宏做软件极性翻转，免拆线且上层统一“正数=前进” */
#ifndef CAR_INVERT_MOTORS
#define CAR_INVERT_MOTORS 1
#endif

/* 把逻辑上的前进/后退翻译成方向引脚（GPIO10/12）的高低电平 */
static WifiIotGpioValue DriveLevel(int forward)
{
#if CAR_INVERT_MOTORS
    return forward ? WIFI_IOT_GPIO_VALUE1 : WIFI_IOT_GPIO_VALUE0;
#else
    return forward ? WIFI_IOT_GPIO_VALUE0 : WIFI_IOT_GPIO_VALUE1;
#endif
}

/* 底层硬件启动电机：cmd 决定正反转，l/r 是逻辑左右轮速度百分比（0~100 非负整数）
 * 实车通道映射：M1(GPIO10方向 + GPIO7/PWM0快慢)=物理右轮，M2(GPIO12方向 + GPIO8/PWM1快慢)=物理左轮
 * 100% 满速直接拉高 GPIO 恒定通电；其余用 PWM 占空比 = (速度*400)/40000 = 速度% */
static unsigned int StartWheels(char cmd, int l, int r)
{
    unsigned int error = 0;
    /* Physical chassis: M1 is the right wheel, M2 is the left wheel.
     * Map both DIR and PWM here so all clients keep logical left/right.
     * Apply the chassis polarity fix to both physical motor channels. */
    WifiIotGpioValue motor1 = DriveLevel(RightForward(cmd));
    WifiIotGpioValue motor2 = DriveLevel(LeftForward(cmd));
    error |= GpioSetOutputVal(WIFI_IOT_GPIO_IDX_10, motor1);
    error |= GpioSetOutputVal(WIFI_IOT_GPIO_IDX_12, motor2);
    if (error != 0) return error;
    /* Stop() sets both enable pins to GPIO outputs low before a change.
     * Hold an enable high for full duty, without a PWM counter edge. */
    if (r == 100) {
        error = GpioSetOutputVal(WIFI_IOT_GPIO_IDX_7, WIFI_IOT_GPIO_VALUE1);
    } else if (r != 0) {
        error |= IoSetFunc(WIFI_IOT_IO_NAME_GPIO_7, WIFI_IOT_IO_FUNC_GPIO_7_PWM0_OUT);
        if (error == 0) error |= PwmStart(WIFI_IOT_PWM_PORT_PWM0, r * 400, 40000);
    }
    if (error != 0) return error;
    if (l == 100) {
        error = GpioSetOutputVal(WIFI_IOT_GPIO_IDX_8, WIFI_IOT_GPIO_VALUE1);
    } else if (l != 0) {
        error |= IoSetFunc(WIFI_IOT_IO_NAME_GPIO_8, WIFI_IOT_IO_FUNC_GPIO_8_PWM1_OUT);
        if (error == 0) error |= PwmStart(WIFI_IOT_PWM_PORT_PWM1, l * 400, 40000);
    }
    return error;
}

static unsigned int Start(char cmd)
{
    return StartWheels(cmd, cmd == '2' ? 0 : (cmd == '7' || cmd == '9' ? 20 : 30),
                       cmd == '1' ? 0 : (cmd == '8' || cmd == 'a' ? 20 : 30));
}

void CarWifiStart(void);
/* 统一速度写入核心（支持持续驾驶 ms=0 和定时段运动 ms>0）：
 * 接收 [-30, 30] 相对轮速，普通模式(fast=0)上限 60%，急速模式(fast=1)上限 100%；
 * 0~15 保持 1:1 细调，超过 15 线性拉升到上限，再按 peak 归一化等比缩放两轮，写共享变量并喂狗 */
static int SetWheels(int l, int r, int fast, unsigned ms)
{
    if (l < -30 || l > 30 || r < -30 || r > 30) return 1;
    osMutexAcquire(g_lock, osWaitForever);
    if (!g_ready || g_busy || g_request ||
        ((l || r) && (g_timed == PENDING_START || g_timed == MOVING_TIMED)) || (ms && g_drive)) {
        osMutexRelease(g_lock); return 1;
    }
    g_timed = ms ? PENDING_START : IDLE;
    g_duration = (ms * osKernelGetTickFreq() + 999u) / 1000u;
    /* Keep the lower half of the joystick unchanged. Above that, increase
     * the outer wheel up to the selected ceiling and preserve the requested turning ratio. */
    int al = l < 0 ? -l : l;
    int ar = r < 0 ? -r : r;
    int peak = al > ar ? al : ar;
    int ceiling = fast ? 100 : 60;
    int target = peak > 15 ? 15 + (ceiling - 15) * (peak - 15) / 15 : peak;
    joy_l = peak ? l * target / peak : 0;
    joy_r = peak ? r * target / peak : 0;
    g_drive = (l || r) ? 'j' : 0;
    g_drive_tick = osKernelGetTickCount();
    osMutexRelease(g_lock);
    return 0;
}

/* 对外暴露的持续控车入口（由 wireless.c 的 control() 以及本文件 CarJoy() 调用） */
int CarSetWheels(int l, int r, int fast)
{
    return SetWheels(l, r, fast, 0);
}

/* 对外暴露的定时段运动入口（由 wireless.c 的 timed 指令调用，跑满 ms 毫秒后车端自动停） */
int CarTimedStart(int l, int r, unsigned ms)
{
    if (!ms || ms > 30000u || (!l && !r)) return 1;
    return SetWheels(l, r, 0, ms);
}

/* 定时段进度查询与心跳续命（由 wireless.c 的 progress 指令调用）：1=已完成，0=运行中并喂狗，-1=已中断/超时 */
int CarTimedProgress(void)
{
    osMutexAcquire(g_lock, osWaitForever);
    unsigned now = osKernelGetTickCount();
    int result = -1;
    if (g_ready && g_timed == TIMED_DONE) result = 1;
    else if (g_ready && (g_timed == PENDING_START || g_timed == MOVING_TIMED)
             && !DriveExpired(now)) {
        g_drive_tick = now;
        result = 0;
    }
    osMutexRelease(g_lock);
    return result;
}

/* 对外暴露的急停接口（给 wireless.c 调用）：不直接碰硬件，只清状态并留 's' 急停纸条让 MotorTask 去停 */
void CarWifiStop(void)
{
    osMutexAcquire(g_lock, osWaitForever);
    g_timed = IDLE;
    g_drive = 0;
    g_request = 's';
    osMutexRelease(g_lock);
}

/* 下面三个是 USB 串口调试命令回调（电脑连 USB 调试台时用）：
 * CarJoy(AT+JOY)：圆形鼠标摇杆/USB导航，解码后直接走 CarSetWheels() */
static hi_u32 CarJoy(hi_s32 argc, const hi_char **argv)
{
    if (argc != 1 || !argv || !argv[0]) return 1;
    const char *s = argv[0];
    for (int i = 0; i < 4; i++) if (s[i] < '0' || s[i] > '9') return 1;
    if (s[4]) return 1;
    int l = (s[0]-'0')*10 + s[1]-'0'-30;
    int r = (s[2]-'0')*10 + s[3]-'0'-30;
    if (l > 30 || r > 30) return 1;
    if (CarSetWheels(l, r, 0)) return 1;
    hi_at_printf("[CAR] JOY ACK\r\n");
    return 0;
}

/* CarCommand(AT+CAR=0~6)：单次点动测试（每次最多跑 0.5s 自动停，装底盘测方向用） */
static hi_u32 CarCommand(hi_s32 argc, const hi_char **argv)
{
    if (argc != 1 || argv == NULL || argv[0] == NULL ||
        argv[0][0] < '0' || argv[0][0] > '6' || argv[0][1] != '\0') return 1;
    osMutexAcquire(g_lock, osWaitForever);
    if (!g_ready || (argv[0][0] != '0' && (g_busy || g_request != 0 || g_drive != 0))) {
        osMutexRelease(g_lock);
        return 1;
    }
    g_request = argv[0][0] == '0' ? 's' : argv[0][0];
    g_timed = IDLE;
    if (argv[0][0] == '0') g_drive = 0;
    osMutexRelease(g_lock);
    hi_at_printf("OK\r\n");
    return 0;
}

/* CarDrive(AT+DRIVE)：电脑键盘按住方向键的持续控制 */
static hi_u32 CarDrive(hi_s32 argc, const hi_char **argv)
{
    if (argc != 1 || argv == NULL || argv[0] == NULL || argv[0][0] == '\0' || argv[0][1] != '\0' ||
        !(argv[0][0] == '0' || (argv[0][0] >= '3' && argv[0][0] <= '9') || argv[0][0] == 'a')) return 1;
    osMutexAcquire(g_lock, osWaitForever);
    if (!g_ready || (argv[0][0] != '0' && (g_busy || g_request != 0 ||
            g_timed == PENDING_START || g_timed == MOVING_TIMED))) {
        osMutexRelease(g_lock); return 1;
    }
    g_timed = IDLE;
    g_drive = argv[0][0] == '0' ? 0 : argv[0][0];
    g_drive_tick = osKernelGetTickCount();
    if (argv[0][0] == '0') g_request = 's';
    osMutexRelease(g_lock);
    hi_at_printf("[CAR] DRIVE ACK %c\r\n", argv[0][0]);
    return 0;
}

static hi_u32 CarInfo(hi_s32 argc, const hi_char **argv)
{
    (void)argc;
    (void)argv;
    hi_at_printf("[CAR] VERSION car-stage1-v12 timed-v1\r\n[CAR] WHEEL MAP left=M2 right=M1\r\n"
                 "[CAR] MOTOR POLARITY invert=%d\r\nOK\r\n", CAR_INVERT_MOTORS);
    return 0;
}

static const at_cmd_func g_commands[] = {
    { "+CAR", 4, CarInfo, NULL, CarCommand, NULL },
    { "+JOY", 4, NULL, NULL, CarJoy, NULL },
    { "+DRIVE", 6, NULL, NULL, CarDrive, NULL }
};

/* 电机控制主线程：全系统唯一直接操作硬件引脚的线程，每 10ms 循环读共享变量并做安全兜底 */
static void MotorTask(void *arg)
{
    unsigned int error;
    (void)arg;
    /* 上电先初始化引脚并立刻调 Stop() 确保停稳，没报错才把 g_ready 置 1 放行控车 */
    error = GpioInit();
    error |= Stop();
    error |= IoSetFunc(WIFI_IOT_IO_NAME_GPIO_10, WIFI_IOT_IO_FUNC_GPIO_10_GPIO);
    error |= IoSetFunc(WIFI_IOT_IO_NAME_GPIO_12, WIFI_IOT_IO_FUNC_GPIO_12_GPIO);
    error |= GpioSetDir(WIFI_IOT_GPIO_IDX_10, WIFI_IOT_GPIO_DIR_OUT);
    error |= GpioSetDir(WIFI_IOT_GPIO_IDX_12, WIFI_IOT_GPIO_DIR_OUT);
    error |= GpioSetOutputVal(WIFI_IOT_GPIO_IDX_10, WIFI_IOT_GPIO_VALUE0);
    error |= GpioSetOutputVal(WIFI_IOT_GPIO_IDX_12, WIFI_IOT_GPIO_VALUE0);
    error |= PwmInit(WIFI_IOT_PWM_PORT_PWM0);
    error |= PwmInit(WIFI_IOT_PWM_PORT_PWM1);
    if (error != 0) { Stop(); printf("[CAR] INIT ERROR %u; keep battery OFF\r\n", error); return; }
    osMutexAcquire(g_lock, osWaitForever);
    g_ready = 1;
    osMutexRelease(g_lock);
    printf("\r\n[CAR] READY - STOPPED - car-stage1-v12 timed-v1\r\n");
    printf("[CAR] WHEEL MAP left=M2 right=M1\r\n");
    printf("[CAR] MOTOR POLARITY invert=%d\r\n", CAR_INVERT_MOTORS);
    printf("[CAR] AT+CAR=n: 1=left 2=right 3=back 4=forward 5=left turn 6=right turn 0=stop\r\n");
    printf("[CAR] Normal 60%% / Sport 100%% PWM; pulse tests 30%%; each test 500ms; wheels OFF ground; no auto-send\r\n");
    int active_l = 0, active_r = 0;
    char active = 0;
    char last_motion = 0;
    unsigned int stopped_at = 0;
    while (1) {
        char cmd;
        osMutexAcquire(g_lock, osWaitForever);
        cmd = g_request;
        g_request = 0;
        if (cmd >= '1' && cmd <= '6') g_busy = 1;
        osMutexRelease(g_lock);
        if (cmd >= '1' && cmd <= '6') {
            error = Stop();
            usleep(100000);
            osMutexAcquire(g_lock, osWaitForever);
            int cancelled = g_request == 's';
            osMutexRelease(g_lock);
            if (!cancelled && error == 0) error = Start(cmd);
            printf("[CAR] TEST %c error=%u\r\n", cmd, error);
            unsigned int began = osKernelGetTickCount();
            unsigned int limit = osKernelGetTickFreq() / 2;
            while (!cancelled && error == 0 && (unsigned int)(osKernelGetTickCount() - began) < limit) {
                usleep(10000);
                osMutexAcquire(g_lock, osWaitForever);
                cancelled = g_request == 's';
                osMutexRelease(g_lock);
            }
            error |= Stop();
            last_motion = cmd;
            stopped_at = osKernelGetTickCount();
            active = 0;
            printf("[CAR] STOP error=%u\r\n", error);
            if (error != 0) {
                osMutexAcquire(g_lock, osWaitForever);
                g_ready = 0;
                osMutexRelease(g_lock);
                printf("[CAR] FAULT - disconnect battery\r\n"); return;
            }
            osMutexAcquire(g_lock, osWaitForever);
            g_request = 0;
            g_busy = 0;
            osMutexRelease(g_lock);
        } else if (cmd == 's') {
            /* 收到外部急停纸条（如 CarWifiStop 写入的 's'），立刻执行底层硬件停车并记下时刻 */
            Stop();
            if (active) stopped_at = osKernelGetTickCount();
            active = 0;
            printf("[CAR] STOP\r\n");
        }
        osMutexAcquire(g_lock, osWaitForever);
        unsigned now = osKernelGetTickCount();
        /* 检查定时段是否跑满设定时长，或者 700ms 固件看门狗是否超时：任一满足就清零 g_drive 停车 */
        int finished = g_timed == MOVING_TIMED && (unsigned)(now - g_started) >= g_duration;
        if (g_drive && DriveExpired(now)) {
            g_timed = IDLE;
            g_drive = 0;
        } else if (finished) {
            g_drive = 0;
        }
        char desired = g_drive;
        int analog = desired == 'j';
        int l = analog ? joy_l : 0, r = analog ? joy_r : 0;
        /* 把左右轮正负号翻译成方向码（'4'前/'3'后/'5'左转/'6'右转），方便后面判断是不是正反转切换 */
        if (analog) desired = l >= 0 ? (r >= 0 ? '4' : '6') : (r >= 0 ? '5' : '3');
        /* 只有目标状态或速度真的变了，才去改动电机 */
        if (desired != active || l != active_l || r != active_r) {
            error = 0;
            if (active) {
                error = Stop();
                stopped_at = osKernelGetTickCount();
                active = 0;
            }
            /* 正反转 100ms 防冲击缓冲：若要反转且停下还不到 100ms(Freq/10)，先跳过启动不持锁死等，下一轮再来 */
            int waiting = Reverses(last_motion, desired) &&
                (unsigned int)(osKernelGetTickCount() - stopped_at) < osKernelGetTickFreq() / 10;
            if (desired && !waiting && error == 0) {
                /* 传给 StartWheels 的 l/r 先取绝对值(0~100%)，正负方向已经装进 desired 里了 */
                error = analog ? StartWheels(desired, l < 0 ? -l : l, r < 0 ? -r : r) : Start(desired);
                if (error == 0) {
                    active = desired; last_motion = desired;
                    if (g_timed == PENDING_START) {
                        g_started = osKernelGetTickCount();
                        g_timed = MOVING_TIMED;
                    }
                }
            }
            /* 万一驱动报错，立刻拉低 g_ready 自锁并急停 */
            if (error != 0) { g_ready = 0; g_drive = 0; g_timed = IDLE; Stop(); active = 0; }
            else if (finished && g_timed == MOVING_TIMED && !active) g_timed = TIMED_DONE;
            active_l = active ? l : 0; active_r = active ? r : 0;
            if (!waiting || error != 0)
                printf("[CAR] DRIVE STATE %c error=%u\r\n", active ? active : '0', error);
            if (error != 0) printf("[CAR] FAULT\r\n");
        }
        osMutexRelease(g_lock);
        usleep(10000);
    }
}

/* 开机入口函数（由最下方 APP_FEATURE_INIT 自动调用）：
 * 顺序：1.建互斥锁 -> 2.注 3 条串口 AT 指令 -> 3.拉起 MotorTask 电机线程 -> 4.调 CarWifiStart() 拉起 Wi-Fi 线程 */
static void CarInit(void)
{
    g_lock = osMutexNew(NULL);
    if (g_lock == NULL) return;
    if (hi_at_register_cmd(g_commands, 3) != 0) {
        printf("[CAR] AT registration failed; keep battery OFF\r\n");
        return;
    }
    /* 填写线程创建配置单：名称、栈内存 4KB、普通优先级 */
    osThreadAttr_t attr = {0};
    attr.name = "CarMotorTest";
    attr.stack_size = 4096;
    attr.priority = osPriorityNormal;
    if (osThreadNew(MotorTask, NULL, &attr) == NULL) printf("[CAR] thread creation failed\r\n");
    else CarWifiStart();
}
APP_FEATURE_INIT(CarInit);
