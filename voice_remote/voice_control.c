#include <stdio.h>
#include <string.h>

#include "cmsis_os2.h"
#include "command.h"
#include "config.h"
#include "remote.h"
#include "voice_control.h"

bool VoiceLocalWants(unsigned int id)
{
#if VOICE_LOCAL_CONTROL
    return id == 22 || id == 23 ||
           (VOICE_LEFT_ID && id == VOICE_LEFT_ID) ||
           (VOICE_RIGHT_ID && id == VOICE_RIGHT_ID);
#else
    (void)id;
    return false;
#endif
}

#if VOICE_LOCAL_CONTROL
#define ECHO_MS 500u
#define MAX_AGE_MS 500u
#define POLL_MS 250u

static osMutexId_t lock;
static unsigned pendingId, lastId;
static uint32_t queuedAt;
static bool active, cancelled;

void VoiceLocalCancel(void)
{
    if (!lock) return;
    osMutexAcquire(lock, osWaitForever);
    pendingId = 0;
    cancelled = true;
    osMutexRelease(lock);
}

void VoiceLocalDispatch(unsigned id)
{
    if (!lock || !VoiceLocalWants(id) || !VoiceCommandsOnline()) return;
    uint32_t now = osKernelGetTickCount();
    osMutexAcquire(lock, osWaitForever);
    /* Don't replay motion after another action, a break in Wi-Fi or a stop. */
    bool drop = active || pendingId || (id == lastId && now - queuedAt < VoiceTicks(ECHO_MS));
    if (!drop) {
        cancelled = false;
        pendingId = lastId = id;
        queuedAt = now;
    }
    osMutexRelease(lock);
    if (drop) printf("[LOCAL] ID=%u ignored: busy or echo\r\n", id);
}

static bool Running(void)
{
    osMutexAcquire(lock, osWaitForever);
    bool ok = !cancelled;
    osMutexRelease(lock);
    return ok && VoiceCommandsOnline();
}

/* Match the exact timed-v1 arm response from firmware/wireless.c. */
static bool ParseSession(const char *reply, char session[10])
{
    const char prefix[] = "{\"session\":\"";
    if (strncmp(reply, prefix, sizeof(prefix) - 1) != 0) return false;
    const char *p = reply + sizeof(prefix) - 1;
    size_t n = strspn(p, "0123456789");
    if (!n || n > 9 || *p == '0' || strcmp(p + n, "\",\"timed\":1}") != 0) return false;
    memcpy(session, p, n);
    session[n] = '\0';
    return true;
}

static void ReleaseControl(unsigned id)
{
    const char *error = NULL;
    for (int i = 0; i < 2 && VoiceCommandsOnline(); ++i) {
        int status = VoicePostControl("stop", NULL, 0, &error);
        if (status == 200) return;
        printf("[LOCAL] ID=%u stop unconfirmed HTTP=%d %s\r\n", id, status, error ? error : "");
        if (status >= 0) return;
    }
}

static void Execute(unsigned id)
{
    if (!Running() || osKernelGetTickCount() - queuedAt >= VoiceTicks(MAX_AGE_MS)) return;
    char reply[96], session[10];
    const char *error = NULL;
    int status = VoicePostControl("arm", reply, sizeof(reply), &error);
    if (status != 200) {
        /* A busy owner may be the navigation PC. Never stop it on an arm refusal. */
        printf("[LOCAL] ID=%u arm HTTP=%d %s\r\n", id, status, error ? error : reply);
        return;
    }
    if (!ParseSession(reply, session)) {
        printf("[LOCAL] ID=%u invalid arm or missing timed-v1\r\n", id);
        ReleaseControl(id);
        return;
    }

    int left = VOICE_LOCAL_LEVEL, right = VOICE_LOCAL_LEVEL;
    unsigned ms = VOICE_FORWARD_MS;
    if (id == 23) left = right = -VOICE_LOCAL_LEVEL;
    if (id == VOICE_LEFT_ID || id == VOICE_RIGHT_ID) {
        left = id == VOICE_LEFT_ID ? -VOICE_LOCAL_LEVEL : VOICE_LOCAL_LEVEL;
        right = -left;
        ms = VOICE_TURN_MS;
    }
    char start[56], query[32];
    snprintf(start, sizeof(start), "timed %s 1 %d %d %u", session, left, right, ms);
    snprintf(query, sizeof(query), "progress %s 1", session);
    printf("[LOCAL] ID=%u timed-v1 wheels=(%d,%d) %ums\r\n", id, left, right, ms);

    uint32_t began = osKernelGetTickCount();
    if (began - queuedAt >= VoiceTicks(MAX_AGE_MS)) {
        ReleaseControl(id);
        return;
    }
    const char *request = start;
    unsigned misses = 0;
    bool done = false;
    while (Running() && osKernelGetTickCount() - began < VoiceTicks(ms + 1200u)) {
        uint32_t sent = osKernelGetTickCount();
        status = VoicePostControl(request, reply, sizeof(reply), &error);
        if (status == 200 && !strcmp(reply, "{\"seq\":1,\"state\":\"done\"}")) {
            done = true;
            break;
        }
        if (status == 200 && !strcmp(reply, "{\"seq\":1,\"state\":\"running\"}")) {
            misses = 0;
            /* Schedule from request start. Don't include network latency in a pulse. */
            uint32_t elapsed = sent - began;
            uint32_t due = VoiceTicks(ms + 30u);
            uint32_t delay = elapsed < due ? due - elapsed : VoiceTicks(80u);
            if (delay > VoiceTicks(POLL_MS)) delay = VoiceTicks(POLL_MS);
            while (Running() && osKernelGetTickCount() - sent < delay) osDelay(VoiceTicks(10u));
        } else {
            printf("[LOCAL] ID=%u %s HTTP=%d %s\r\n", id, request == start ? "timed" : "progress",
                   status, error ? error : reply);
            if (status >= 0 || ++misses >= 3) break;
            osDelay(VoiceTicks(20u));
        }
        /* A missing acknowledgement never causes a second motion command. */
        request = query;
    }
    ReleaseControl(id);
    printf("[LOCAL] ID=%u %s\r\n", id, done ? "timed done" : "cancelled or unconfirmed");
}

static void LocalTask(void *argument)
{
    (void)argument;
    for (;;) {
        osMutexAcquire(lock, osWaitForever);
        unsigned id = pendingId;
        pendingId = 0;
        active = id != 0;
        osMutexRelease(lock);
        if (id) {
            Execute(id);
        } else {
            osDelay(VoiceTicks(20));
        }
    }
}

void VoiceLocalStart(void)
{
    lock = osMutexNew(NULL);
    if (!lock) {
        printf("[LOCAL] mutex failed\r\n");
        return;
    }
    const osThreadAttr_t attributes = {
        .name = "VoiceLocal",
        .stack_size = 4096,
        .priority = osPriorityNormal,
    };
    if (osThreadNew(LocalTask, NULL, &attributes) == NULL) {
        printf("[LOCAL] thread failed\r\n");
        return;
    }
    printf("[LOCAL] handset timed-v1 left=%u right=%u level=%u straight=%ums turn=%ums\r\n",
           (unsigned)VOICE_LEFT_ID, (unsigned)VOICE_RIGHT_ID, (unsigned)VOICE_LOCAL_LEVEL,
           (unsigned)VOICE_FORWARD_MS, (unsigned)VOICE_TURN_MS);
}
#else
void VoiceLocalStart(void) {}
void VoiceLocalCancel(void) {}
void VoiceLocalDispatch(unsigned id) { (void)id; }
#endif
