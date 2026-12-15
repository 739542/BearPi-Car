// Generated offline mirror; edit diagrams-spec.json then rebuild.
window.PRESENTATION_DIAGRAMS = {
  "schemaVersion": "1.0",
  "auditDate": "2026-12-05",
  "repositoryCommit": "47fdb39",
  "workingTreeNote": "含审计期间新增的返程实现；逐文件快照以source-audit.json为准，不能只按HEAD复现。",
  "conventions": {
    "indexes": "演示页码从1开始；节点ID仅在各图内唯一",
    "units": "各数值显式注明；原始SfM坐标不是厘米或GS查看器坐标",
    "sourcePolicy": "当前实现看源码；历史文档和硬件记录单独标注",
    "measurementPolicy": "未提供本次实车性能测量；配置/规划/模拟测试不得画成实测指标",
    "evidenceKinds": [
      "source_configuration",
      "documented_specification",
      "recorded_input",
      "planning_result",
      "historical_boot",
      "software_test",
      "proposed"
    ],
    "missingSource": "docs/voice-final-plan.md",
    "unknownPerformance": {
      "asrAccuracy": null,
      "positionAccuracyCm": null,
      "navigationSuccessRate": null,
      "actualTopSpeedCmS": null
    }
  },
  "capabilityMap": {
    "title": "从输入到可执行任务",
    "nodes": [
      {
        "id": "input",
        "title": "多端输入",
        "subtitle": "Web / Desktop / 离线语音",
        "source": {
          "file": "web/app.js",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "perception",
        "title": "照片感知",
        "subtitle": "SfM / DINO / SAM 2.1",
        "source": {
          "file": "tools/reconstruct_scene.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "plan",
        "title": "几何规划",
        "subtitle": "尺度 / 通路 / A*",
        "source": {
          "file": "tools/auto_navigation_geometry.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "act",
        "title": "执行轮控",
        "subtitle": "HTTP / USB / PWM",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "input",
        "target": "act",
        "direction": "forward",
        "protocol": "基础驾驶"
      },
      {
        "source": "input",
        "target": "plan",
        "direction": "forward",
        "protocol": "扩展任务"
      },
      {
        "source": "perception",
        "target": "plan",
        "direction": "forward",
        "protocol": "目标与几何"
      },
      {
        "source": "plan",
        "target": "act",
        "direction": "forward",
        "protocol": "标定时长"
      }
    ]
  },
  "evolution": {
    "title": "能力演进（不推测发布日期）",
    "lanes": [
      {
        "id": "control",
        "title": "操控",
        "stages": [
          "电机点动",
          "USB键盘/摇杆",
          "车端热点Web"
        ],
        "source": {
          "file": "docs/design.md",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "voice",
        "title": "语音",
        "stages": [
          "命令ID读取",
          "车端邮箱",
          "基础动作本地直控"
        ],
        "source": {
          "file": "voice_remote/voice_control.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "scene",
        "title": "场景",
        "stages": [
          "手工前后点/蓝杯",
          "GS查看与坐标对齐",
          "标记尺度/自动目标/通路检查"
        ],
        "source": {
          "file": "tools/scene_navigation.py",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "note": "这是功能依赖的叙事顺序，不是从提交记录统计的发布年表。"
  },
  "systemArch": {
    "title": "端侧控制与上位机感知",
    "nodes": [
      {
        "id": "web",
        "title": "手机浏览器",
        "subtitle": "车端嵌入网页",
        "source": {
          "file": "web/board_transport.js",
          "line": 1,
          "anchor": null
        },
        "lane": "user"
      },
      {
        "id": "desktop",
        "title": "桌面控制台",
        "subtitle": "Tkinter / 串口",
        "source": {
          "file": "desktop/control_panel.py",
          "line": 1,
          "anchor": null
        },
        "lane": "computer"
      },
      {
        "id": "asr",
        "title": "离线识别模块",
        "subtitle": "SEN0539 / DF2301Q",
        "source": {
          "file": "voice_remote/main.c",
          "line": 1,
          "anchor": null
        },
        "lane": "handheld"
      },
      {
        "id": "remote",
        "title": "手持Hi3861",
        "subtitle": "读取ID / 本地动作 / 上报",
        "source": {
          "file": "voice_remote/voice_control.c",
          "line": 1,
          "anchor": null
        },
        "lane": "handheld"
      },
      {
        "id": "http",
        "title": "车端热点HTTP",
        "subtitle": "192.168.4.1:80",
        "source": {
          "file": "firmware/wireless.c",
          "line": 1,
          "anchor": null
        },
        "lane": "car"
      },
      {
        "id": "mailbox",
        "title": "语音邮箱",
        "subtitle": "4项 / 2秒 TTL",
        "source": {
          "file": "firmware/wireless.c",
          "line": 1,
          "anchor": null
        },
        "lane": "car"
      },
      {
        "id": "motor",
        "title": "轮控任务",
        "subtitle": "CarSetWheels / MotorTask",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 1,
          "anchor": null
        },
        "lane": "car"
      },
      {
        "id": "gateway",
        "title": "电脑语音网关",
        "subtitle": "默认127.0.0.1:8766",
        "source": {
          "file": "tools/voice_gateway.py",
          "line": 1,
          "anchor": null
        },
        "lane": "computer"
      },
      {
        "id": "scene",
        "title": "场景处理与规划",
        "subtitle": "SfM / GS / 语义 / A*",
        "source": {
          "file": "tools/scene_navigation.py",
          "line": 1,
          "anchor": null
        },
        "lane": "computer"
      },
      {
        "id": "dashboard",
        "title": "Dashboard",
        "subtitle": "SuperSplat / 目标 / 路线",
        "source": {
          "file": "dashboard/dashboard.js",
          "line": 1,
          "anchor": null
        },
        "lane": "computer"
      }
    ],
    "edges": [
      {
        "source": "web",
        "target": "http",
        "direction": "forward",
        "protocol": "POST /control · 纯文本 · X-Car-Control: 1"
      },
      {
        "source": "desktop",
        "target": "motor",
        "direction": "forward",
        "protocol": "USB 115200 · AT+JOY / AT+CAR / AT+DRIVE"
      },
      {
        "source": "asr",
        "target": "remote",
        "direction": "forward",
        "protocol": "I²C1 · 地址0x64 · 寄存器0x02命令ID"
      },
      {
        "source": "remote",
        "target": "http",
        "direction": "forward",
        "protocol": "基础动作 POST /control"
      },
      {
        "source": "remote",
        "target": "mailbox",
        "direction": "forward",
        "protocol": "POST /voice/command · JSON ID/event"
      },
      {
        "source": "mailbox",
        "target": "gateway",
        "direction": "forward",
        "protocol": "网关 --poll-car 拉取 GET /tasks/next",
        "requestDirection": "gateway→mailbox"
      },
      {
        "source": "http",
        "target": "motor",
        "direction": "forward",
        "protocol": "CarSetWheels / CarWifiStop"
      },
      {
        "source": "gateway",
        "target": "scene",
        "direction": "forward",
        "protocol": "意图 → 路线/动作"
      },
      {
        "source": "gateway",
        "target": "http",
        "direction": "forward",
        "protocol": "arm → drive SESSION SEQ L R → stop"
      },
      {
        "source": "scene",
        "target": "dashboard",
        "direction": "forward",
        "protocol": "同源场景数据 / 模型 / 路线"
      }
    ],
    "boundaries": [
      "无必需云端服务",
      "USB不受无线session统一仲裁",
      "--watch-car仅查询状态；--poll-car才取邮箱"
    ]
  },
  "firmwareControl": {
    "title": "会话与电机安全分层",
    "nodes": [
      {
        "id": "idle",
        "title": "空闲",
        "subtitle": "STOPPED",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "armed",
        "title": "持有会话",
        "subtitle": "arm / arm-fast",
        "source": {
          "file": "firmware/wireless.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "drive",
        "title": "持续轮控",
        "subtitle": "递增SEQ + [-30,30]",
        "source": {
          "file": "firmware/wireless.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "wheels",
        "title": "左右轮输出",
        "subtitle": "M2左 / M1右",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "idle",
        "target": "armed",
        "direction": "forward",
        "protocol": "POST /control arm"
      },
      {
        "source": "armed",
        "target": "drive",
        "direction": "forward",
        "protocol": "drive SESSION SEQ L R"
      },
      {
        "source": "drive",
        "target": "wheels",
        "direction": "forward",
        "protocol": "CarSetWheels"
      },
      {
        "source": "drive",
        "target": "idle",
        "direction": "forward",
        "protocol": "stop / 请求检查会话过期 / 电机看门狗"
      }
    ],
    "pinout": [
      {
        "wheel": "左",
        "motor": "M2",
        "dirGpio": 12,
        "pwmGpio": 8,
        "pwmPort": 1
      },
      {
        "wheel": "右",
        "motor": "M1",
        "dirGpio": 10,
        "pwmGpio": 7,
        "pwmPort": 0
      }
    ],
    "pwm": {
      "inputRange": [
        -30,
        30
      ],
      "unchangedPeakAtMost": 15,
      "normalCeilingPercent": 60,
      "fastCeilingPercent": 100,
      "example": {
        "input": [
          20,
          20
        ],
        "normalDutyPercent": [
          30,
          30
        ]
      },
      "call": "PwmStart(port, duty * 400, 40000)",
      "note": "40000为调用周期参数，不能标成40kHz；100%用GPIO高电平。"
    },
    "buildFlow": [
      "embed_web.py替换通信层并嵌入资源",
      "BUILD.gn选择motor_test.c与wireless.c",
      "build_car.py加锁/临时SDK配置/构建",
      "finally恢复SDK配置；成功后记录哈希"
    ],
    "metrics": [
      {
        "id": "session",
        "title": "无线会话过期",
        "value": 600,
        "unit": "ms",
        "evidenceKind": "source_configuration",
        "source": {
          "file": "firmware/wireless.c",
          "line": 90,
          "anchor": "osKernelGetTickFreq()*6/10"
        },
        "trigger": "下一次control请求"
      },
      {
        "id": "watchdog",
        "title": "未刷新主动停",
        "value": 700,
        "unit": "ms",
        "evidenceKind": "source_configuration",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 266,
          "anchor": "osKernelGetTickFreq() * 7 / 10"
        },
        "trigger": "MotorTask约10ms轮询"
      },
      {
        "id": "reverse",
        "title": "换向停止间隔",
        "value": 100,
        "unit": "ms",
        "evidenceKind": "source_configuration",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 282,
          "anchor": "Reverse only after 100 ms"
        }
      }
    ],
    "caveat": "当前左右轮映射与极性仍需烧录实测；历史v12清单不覆盖当前源文件。"
  },
  "interaction": {
    "title": "输入混控到左右轮",
    "nodes": [
      {
        "id": "web",
        "title": "双指触控",
        "subtitle": "油门 / 转向",
        "source": {
          "file": "web/app.js",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "joystick",
        "title": "桌面摇杆",
        "subtitle": "死区0.10 / 倒车10°渐变",
        "source": {
          "file": "desktop/joystick.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "route",
        "title": "路线编辑",
        "subtitle": "1–40步 / 总点动≤80",
        "source": {
          "file": "desktop/routes.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "wheels",
        "title": "左右轮值",
        "subtitle": "统一逻辑方向",
        "source": {
          "file": "firmware/motor_test.c",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "web",
        "target": "wheels",
        "direction": "forward",
        "protocol": "100ms tick /control"
      },
      {
        "source": "joystick",
        "target": "wheels",
        "direction": "forward",
        "protocol": "AT+JOY · 150ms刷新"
      },
      {
        "source": "route",
        "target": "wheels",
        "direction": "forward",
        "protocol": "AT+CAR · 匹配TEST与STOP回执"
      }
    ],
    "asset": {
      "path": "assets/cockpit.gif",
      "source": "docs/media/cockpit.gif",
      "width": 1055,
      "height": 488,
      "frames": 17,
      "meaning": "手机驾驶台网页录屏",
      "notEvidenceOf": "车辆真实轨迹或控制精度"
    },
    "recording": {
      "format": "[relativeMilliseconds,x,y]",
      "storage": "localStorage",
      "meaning": "输入轨迹而非测得的位置"
    }
  },
  "voiceState": {
    "title": "三个线程协作",
    "nodes": [
      {
        "id": "reader",
        "title": "VoiceReader",
        "subtitle": "I²C读ID / F1唤醒",
        "source": {
          "file": "voice_remote/main.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "baseline",
        "title": "基线与变化事件",
        "subtitle": "首次成功只建立基线",
        "source": {
          "file": "voice_remote/command.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "local",
        "title": "VoiceLocal",
        "subtitle": "基础动作 arm/drive/stop",
        "source": {
          "file": "voice_remote/voice_control.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "queue",
        "title": "上报队列",
        "subtitle": "8项 / 500ms / 离线清空",
        "source": {
          "file": "voice_remote/command.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "remote",
        "title": "VoiceRemote",
        "subtitle": "扫描BSSID / DHCP / 上报",
        "source": {
          "file": "voice_remote/remote.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "http",
        "title": "共享HTTP工具",
        "subtitle": "180ms总期限 / 不重试",
        "source": {
          "file": "voice_remote/voice_http.c",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "reader",
        "target": "baseline",
        "direction": "forward",
        "protocol": "100ms读取"
      },
      {
        "source": "baseline",
        "target": "local",
        "direction": "forward",
        "protocol": "22/23 + 已配置学习左右ID"
      },
      {
        "source": "baseline",
        "target": "queue",
        "direction": "forward",
        "protocol": "扩展ID / 24停车"
      },
      {
        "source": "baseline",
        "target": "local",
        "direction": "forward",
        "protocol": "24取消"
      },
      {
        "source": "queue",
        "target": "remote",
        "direction": "forward",
        "protocol": "在线且事件未超时"
      },
      {
        "source": "local",
        "target": "http",
        "direction": "forward",
        "protocol": "POST /control"
      },
      {
        "source": "remote",
        "target": "http",
        "direction": "forward",
        "protocol": "POST /voice/command"
      }
    ],
    "registers": {
      "address7bit": "0x64",
      "sdkAddress": "0x64 << 1",
      "command": "0x02",
      "reply": "0x03",
      "mute": "0x04",
      "volume": "0x05",
      "wake": "0x06"
    },
    "modules": [
      {
        "file": "main.c",
        "role": "入口与读ID"
      },
      {
        "file": "command.c",
        "role": "去重/队列/分流"
      },
      {
        "file": "remote.c",
        "role": "Wi-Fi与上报线程"
      },
      {
        "file": "voice_control.c",
        "role": "本地动作线程"
      },
      {
        "file": "voice_http.c",
        "role": "有界HTTP请求"
      },
      {
        "file": "config.h",
        "role": "可覆盖配置"
      }
    ],
    "actions": [
      {
        "id": 22,
        "action": "forward",
        "wheelLevel": 20,
        "durationMs": 500
      },
      {
        "id": 23,
        "action": "backward",
        "wheelLevel": 20,
        "durationMs": 500
      },
      {
        "id": "VOICE_LEFT_ID / VOICE_RIGHT_ID",
        "action": "turn",
        "defaultId": 0,
        "enabledByDefault": false,
        "wheelLevel": 18,
        "durationMs": 300
      }
    ],
    "caveat": "24取消与本地pendingId并发需要专项验证，不宣称彻底清除所有本地排队动作。"
  },
  "voicePipeline": {
    "title": "扩展口令与监控分流",
    "nodes": [
      {
        "id": "id",
        "title": "识别命令ID",
        "subtitle": "模块负责离线识别",
        "source": {
          "file": "voice_remote/main.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "mailbox",
        "title": "车端邮箱",
        "subtitle": "停车优先 / TTL",
        "source": {
          "file": "firmware/wireless.c",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "map",
        "title": "网关语义映射",
        "subtitle": "9类意图 / 宏1–12步",
        "source": {
          "file": "tools/voice_map.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "execute",
        "title": "执行器",
        "subtitle": "当前申请普通arm",
        "source": {
          "file": "tools/run_car_route.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "monitor",
        "title": "日志监控",
        "subtitle": "8770 /api/state",
        "source": {
          "file": "tools/voice_monitor.py",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "id",
        "target": "mailbox",
        "direction": "forward",
        "protocol": "车端 POST /voice/command"
      },
      {
        "source": "mailbox",
        "target": "map",
        "direction": "forward",
        "protocol": "GET /tasks/next → 网关处理"
      },
      {
        "source": "map",
        "target": "execute",
        "direction": "forward",
        "protocol": "forward / backward / turn / target / home / stop / fast / level / macro"
      },
      {
        "source": "id",
        "target": "monitor",
        "direction": "forward",
        "protocol": "USB串口日志115200"
      },
      {
        "source": "execute",
        "target": "monitor",
        "direction": "forward",
        "protocol": "网关状态查询"
      }
    ],
    "mapping": {
      "version": 1,
      "defaults": {
        "level": 20,
        "ms": 500
      },
      "commands": {
        "22": {
          "do": "forward",
          "ms": 500
        },
        "23": {
          "do": "backward",
          "ms": 500
        },
        "24": {
          "do": "stop"
        },
        "5": {
          "do": "turn",
          "deg": 30
        },
        "6": {
          "do": "turn",
          "deg": -30
        },
        "7": {
          "do": "target",
          "target": "blue_cup"
        },
        "8": {
          "do": "target",
          "target": "figurine"
        },
        "9": {
          "do": "home"
        },
        "10": {
          "do": "macro",
          "steps": [
            {
              "do": "turn",
              "deg": 90
            },
            {
              "do": "forward",
              "ms": 400
            },
            {
              "do": "stop"
            }
          ]
        },
        "11": {
          "do": "fast"
        },
        "12": {
          "do": "level",
          "delta": 5
        }
      }
    },
    "knownGaps": [
      "fast仅修改self.fast，execute未使用arm-fast",
      "macro中stop子步骤跳过，最终finally停车",
      "figurine映射与部分场景toy_figurine需统一"
    ],
    "monitor": {
      "reportMs": "电脑收到ID日志到上报日志的间隔，不是ASR延迟",
      "inject": "/api/inject仅向监控注入事件",
      "eventCapacity": 100,
      "logCapacity": 240
    }
  },
  "reconstructionPipeline": {
    "title": "几何与语义双路关联",
    "nodes": [
      {
        "id": "photos",
        "title": "多视角照片",
        "subtitle": "相同照片与注册相机",
        "source": {
          "file": "tools/reconstruct_scene.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "sfm",
        "title": "稀疏重建",
        "subtitle": "SIFT → 穷举匹配 → 增量SfM",
        "source": {
          "file": "tools/reconstruct_scene.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "gs",
        "title": "Gaussian展示",
        "subtitle": "Brush → Gaussian PLY",
        "source": {
          "file": "tools/train_gaussians.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "mask",
        "title": "检测与掩码",
        "subtitle": "Grounding DINO tiny / SAM2.1 tiny",
        "source": {
          "file": "tools/segment_tabletop.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "associate",
        "title": "跨视角关联",
        "subtitle": "共享轨迹 / 互为最佳 / 歧义拒绝",
        "source": {
          "file": "tools/auto_scene_targets.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "targets",
        "title": "可信三维目标",
        "subtitle": "≥2视角 / ≥6可靠点",
        "source": {
          "file": "tools/auto_scene_targets.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "hull",
        "title": "历史视觉外壳",
        "subtitle": "≥3视角 / 体素交集 / 最大连通分量",
        "source": {
          "file": "tools/cup_visual_hull.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "outline",
        "title": "GS显示轮廓",
        "subtitle": "掩码筛选高斯中心",
        "source": {
          "file": "tools/gs_mask_outline.py",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "photos",
        "target": "sfm",
        "direction": "forward",
        "protocol": "RGB照片"
      },
      {
        "source": "sfm",
        "target": "gs",
        "direction": "forward",
        "protocol": "注册相机 / 图像"
      },
      {
        "source": "photos",
        "target": "mask",
        "direction": "forward",
        "protocol": "图像"
      },
      {
        "source": "sfm",
        "target": "associate",
        "direction": "forward",
        "protocol": "3D轨迹与投影"
      },
      {
        "source": "mask",
        "target": "associate",
        "direction": "forward",
        "protocol": "同类实例掩码"
      },
      {
        "source": "associate",
        "target": "targets",
        "direction": "forward",
        "protocol": "多视角一致性"
      },
      {
        "source": "sfm",
        "target": "hull",
        "direction": "forward",
        "protocol": "相机位姿"
      },
      {
        "source": "mask",
        "target": "hull",
        "direction": "forward",
        "protocol": "轮廓投影求交"
      },
      {
        "source": "gs",
        "target": "outline",
        "direction": "forward",
        "protocol": "稠密GS中心"
      },
      {
        "source": "mask",
        "target": "outline",
        "direction": "forward",
        "protocol": "掩码支持"
      }
    ],
    "configurations": {
      "brushGatewaySteps": 2500,
      "brushStandaloneSteps": 3000,
      "maxResolution": 1200,
      "maxSplats": 180000,
      "refineEvery": 50,
      "sharedTracksMinimum": 3,
      "sharedTrackFractionMinimum": 0.25,
      "visualHullDilationPx": 4
    },
    "note": "配置/阈值不是本次实测；GS与外壳用于显示，不绕过通路检查。"
  },
  "navigationDemo": {
    "title": "历史蓝杯案例与当前规划链",
    "nodes": [
      {
        "id": "scale",
        "title": "尺度与朝向",
        "subtitle": "历史间隙 / 新ArUco5cm",
        "source": {
          "file": "tools/auto_navigation_geometry.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "align",
        "title": "GS坐标对齐",
        "subtitle": "SVD相似变换 / [-x,-y,z]",
        "source": {
          "file": "tools/align_navigation_gs.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "plan",
        "title": "通路检查与规划",
        "subtitle": "圆车A* / 矩形扫掠",
        "source": {
          "file": "tools/vehicle_footprint.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "time",
        "title": "标定为时长",
        "subtitle": "t=d/v；t=|θ|/ω",
        "source": {
          "file": "tools/run_car_route.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "execute",
        "title": "执行与过期门禁",
        "subtitle": "scene_id / revision / motion_epoch",
        "source": {
          "file": "tools/voice_gateway.py",
          "line": 1,
          "anchor": null
        }
      },
      {
        "id": "view",
        "title": "SuperSplat看板",
        "subtitle": "目标选择 / 路线显示",
        "source": {
          "file": "dashboard/dashboard.js",
          "line": 1,
          "anchor": null
        }
      }
    ],
    "edges": [
      {
        "source": "scale",
        "target": "plan",
        "direction": "forward",
        "protocol": "厘米平面与障碍"
      },
      {
        "source": "align",
        "target": "view",
        "direction": "forward",
        "protocol": "统一显示坐标"
      },
      {
        "source": "plan",
        "target": "time",
        "direction": "forward",
        "protocol": "路径分段"
      },
      {
        "source": "time",
        "target": "execute",
        "direction": "forward",
        "protocol": "每100ms刷新轮控"
      },
      {
        "source": "plan",
        "target": "view",
        "direction": "forward",
        "protocol": "候选路线"
      }
    ],
    "source": {
      "file": "dashboard/demo/scene_push_blue_cup.json",
      "line": 1,
      "anchor": null
    },
    "rawScene": {
      "turn_deg": 10.342294782868915,
      "distance_cm": 36.812861524430346,
      "measured_gap_cm": 34.0,
      "stand_off_cm": -3.0,
      "cm_per_scene_unit": 5.164140031145244,
      "geometry": {
        "up": [
          -0.06099551699424533,
          -0.91493275491368,
          -0.39897067673285064
        ],
        "start": [
          7.051207593003934,
          1.8377653357614734,
          15.895391980303543
        ],
        "front": [
          4.902311734388286,
          1.725145969125033,
          16.48218237591231
        ],
        "target": [
          -2.2590090099999998,
          1.003696869,
          16.38107205
        ],
        "stop": [
          -0.03904693334898823,
          1.9961433422939452,
          16.61616804579306
        ]
      },
      "push_cm": 3.0,
      "name": "桌面场景",
      "point_cloud": "cup_and_car_semantic.ply"
    },
    "baselineScene": {
      "turn_deg": 10.342294782868915,
      "distance_cm": 23.812861524430346,
      "measured_gap_cm": 34.0,
      "stand_off_cm": 10.0,
      "cm_per_scene_unit": 5.164140031145244,
      "geometry": {
        "up": [
          -0.06099551699424533,
          -0.91493275491368,
          -0.39897067673285064
        ],
        "start": [
          7.051207593003934,
          1.8377653357614734,
          15.895391980303543
        ],
        "front": [
          4.902311734388286,
          1.725145969125033,
          16.48218237591231
        ],
        "target": [
          -2.2590090099999998,
          1.003696869,
          16.38107205
        ],
        "stop": [
          2.4647874610899896,
          1.9402141371286319,
          16.361635024904547
        ]
      },
      "name": "桌面场景",
      "point_cloud": "cup_and_car_semantic.ply"
    },
    "otherObjects": [
      {
        "id": "headphones",
        "name": "黑色耳机",
        "keywords": [
          "耳机",
          "头戴耳机",
          "headphones",
          "black headphones"
        ],
        "unavailable_reason": "耳机前方有线缆，当前场景还没有确认可通过的路线。",
        "observations": {
          "1.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              1181.217,
              254.5
            ]
          },
          "2.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              1177.903,
              274.791
            ]
          },
          "3.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              1201.313,
              367.958
            ]
          }
        }
      },
      {
        "id": "power_strip",
        "name": "白色插排",
        "keywords": [
          "插排",
          "插线板",
          "排插",
          "电源插座",
          "power strip",
          "socket"
        ],
        "unavailable_reason": "插排周围有电源线和插头，当前场景还没有确认可通过的路线。",
        "observations": {
          "1.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              695.824,
              393.095
            ]
          },
          "3.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              736.829,
              456.545
            ]
          },
          "4.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              775.976,
              456.888
            ]
          }
        }
      },
      {
        "id": "laptop",
        "name": "笔记本电脑",
        "keywords": [
          "电脑",
          "笔记本",
          "laptop",
          "computer"
        ],
        "unavailable_reason": "这个标记落在屏幕上。还需要在桌面上选一个可达的停车点。",
        "observations": {
          "1.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              1625.215,
              160.52
            ]
          },
          "3.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              1610.056,
              278.632
            ]
          },
          "4.jpg": {
            "image_size": [
              1706,
              1279
            ],
            "center": [
              1688.006,
              401.949
            ]
          }
        }
      }
    ],
    "topView": {
      "units": "cm",
      "origin": "geometry.start",
      "xAxis": "投影到桌面的初始车头方向",
      "yAxis": "up × forward（左侧）",
      "basis": {
        "up": [
          -0.06099551699424533,
          -0.91493275491368,
          -0.39897067673285064
        ],
        "forward": [
          -0.963450316692291,
          -0.050492518758663,
          0.26308552376542954
        ],
        "left": [
          -0.2608505974157028,
          0.4004354623849768,
          -0.878412435187709
        ]
      },
      "points": {
        "start": [
          0.0,
          0.0
        ],
        "front": [
          11.518185145590179,
          0.0
        ],
        "target": [
          47.19931420151802,
          8.613566395883712
        ],
        "stop": [
          36.21475490433697,
          6.608956107864993
        ]
      },
      "formula": "[dot(p-start,forward),dot(p-start,left)] * cm_per_scene_unit",
      "derived": true,
      "notMeasured": "仅为原始规划数据的二维投影，不推测桌面边界和杯子半径"
    },
    "metrics": [
      {
        "id": "gap",
        "title": "文件记录的间隙输入",
        "value": 34.0,
        "unit": "cm",
        "evidenceKind": "recorded_input",
        "source": {
          "file": "dashboard/demo/scene_push_blue_cup.json",
          "line": 4,
          "anchor": "measured_gap_cm"
        }
      },
      {
        "id": "turn",
        "title": "规划转角",
        "value": 10.342294782868915,
        "unit": "deg",
        "evidenceKind": "planning_result",
        "source": {
          "file": "dashboard/demo/scene_push_blue_cup.json",
          "line": 2,
          "anchor": "turn_deg"
        }
      },
      {
        "id": "distance",
        "title": "规划前进距离",
        "value": 36.812861524430346,
        "unit": "cm",
        "evidenceKind": "planning_result",
        "source": {
          "file": "dashboard/demo/scene_push_blue_cup.json",
          "line": 3,
          "anchor": "distance_cm"
        }
      }
    ],
    "caveats": [
      "desktop_objects只有图像坐标与不可达原因，不含3D物体位置",
      "历史push=3cm不等于当前contact默认gap=2cm/overlap=1cm",
      "执行后为预计位姿，无实时定位反馈；接触执行使当前场景失效"
    ],
    "returnHome": {
      "source": {
        "file": "tools/return_navigation.py",
        "line": 9,
        "anchor": "def plan_retrace_home"
      },
      "algorithm": [
        "记录已完成路径段",
        "逆序倒车平移",
        "在原转弯位置撤销转角",
        "矩形车身逐段扫掠检查",
        "恢复拍摄时估计位姿"
      ],
      "limits": [
        "仅矩形车身",
        "倒车暂用前进标定速度",
        "仅接触后的初始撤离可豁免该目标独占栅格",
        "未知区域与其他障碍不豁免",
        "完成返程仍需更新场景才能发起新物体任务",
        "无实时定位反馈"
      ],
      "tests": [
        "verification/test_return_home.py",
        "verification/return_home.cjs"
      ],
      "evidenceKind": "software_test"
    }
  },
  "verification": {
    "title": "证据分层",
    "layers": [
      {
        "id": "build",
        "title": "构建清单",
        "kind": "source_configuration",
        "files": [
          "verification/v11-manifest.json",
          "verification/v12-manifest.json"
        ],
        "status": "hardware_test=NOT_RUN"
      },
      {
        "id": "boot",
        "title": "历史启动记录",
        "kind": "historical_boot",
        "files": [
          "verification/boot-v11.txt",
          "verification/boot-v12.txt"
        ],
        "status": "STOPPED / VERSION / AP READY"
      },
      {
        "id": "tests",
        "title": "软件回归",
        "kind": "software_test",
        "files": [
          "verification/auto_activation.py",
          "verification/auto_geometry.py",
          "verification/auto_targets.py",
          "verification/test_contact_navigation.py",
          "verification/test_vehicle_footprint.py"
        ],
        "status": "本次执行结果见VALIDATION.md，不是实车验收"
      }
    ],
    "manifests": {
      "v11": {
        "program": "car-stage1-v11",
        "sha256": "982bbb36c8594ed94ff12b5e5c75e2b085706d2f803facbf14f5afab363c35cb",
        "source_sha256": "d6f99b082b05ecc481c56cd87d332ce194ff4f7517c75fb7975d58b0873b4da0",
        "hardware_test": "NOT_RUN"
      },
      "v12": {
        "program": "car-stage1-v12",
        "sha256": "eebe179a98dc400234c8c3d18f9277e1ff1e9d40d916b4c0c438be351ccae967",
        "source_sha256": "aa9aed6455df9c544182fb1be1e8e033f9ea3bdbd4b92debff91b6a101c19363",
        "hardware_test": "NOT_RUN"
      }
    },
    "currentMotorSha256": "a19c0649ec96a152e34f7ac1f4752a933e624f4f336b746fef1b6b170b500a0f",
    "unsatisfied": [
      "当前轮序/极性烧录复测",
      "五种口令与取消并发专项",
      "速度/停止距离/终点误差实测"
    ]
  },
  "roadmap": {
    "title": "从可检查任务链到运动反馈",
    "items": [
      {
        "id": "delivered",
        "title": "当前实现",
        "subtitle": "多端输入 / 语音分流 / 照片到路线",
        "status": "implemented"
      },
      {
        "id": "validate",
        "title": "先完成复测",
        "subtitle": "轮序与极性 / 断连停车 / 同档运动标定",
        "status": "pending_hardware"
      },
      {
        "id": "fix",
        "title": "补齐语义与并发",
        "subtitle": "fast / macro stop / 本地取消 / 目标ID",
        "status": "known_gap"
      },
      {
        "id": "feedback",
        "title": "引入运动反馈",
        "subtitle": "编码器或视觉定位 / 动态障碍",
        "status": "proposed"
      }
    ],
    "sources": [
      {
        "file": "docs/hardware.md",
        "line": 1,
        "anchor": null
      },
      {
        "file": "tools/run_car_route.py",
        "line": 1,
        "anchor": null
      },
      {
        "file": "voice_remote/voice_control.c",
        "line": 1,
        "anchor": null
      }
    ]
  }
};
