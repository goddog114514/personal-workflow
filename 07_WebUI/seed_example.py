# -*- coding: utf-8 -*-
"""仓库内置的通用示例种子（不含任何个人数据）。

与本地真实种子 `seed.py` 暴露完全相同的接口：`META / DOMAINS / DOMAIN_ORDER / DOMAIN_TITLES`。
`server.py` 在找不到 `seed.py` 时回退到本文件，用于 07_WebUI/store 为空时写入最小演示数据。
"""
import json

META = json.loads(r'''{
  "version": "v0.1.0",
  "schema": 1,
  "generatedAt": "2026-09-01 08:00",
  "date": "2026-09-07",
  "weekday": "周一",
  "dayState": "进行中",
  "keyword": "演示数据 · 可直接开始",
  "reminderEnabled": false,
  "designReference": "SOC 参数网 · Claude 米白编辑风格（5 套主题）",
  "hero": {
    "nextStep": "这是安装版自带的演示数据；你在界面里的每一次保存都只写入本机，可随时在首页替换为你的真实课程与目标。"
  },
  "onboarding": [
    {
      "label": "建立文件夹、核心文件与运行规则",
      "done": true
    },
    {
      "label": "填写最小基线：目标、课表、作息",
      "done": false
    },
    {
      "label": "确认提醒时间、时区与可用渠道",
      "done": false
    },
    {
      "label": "让 Agent 生成第一份今日安排",
      "done": false
    }
  ],
  "baseline": {
    "schedule": true,
    "sleep": false,
    "goals": false
  },
  "today": {
    "status": "待规划",
    "top3": [
      {
        "text": "打开「课程表」，把示例课程换成你的真实课表",
        "tag": "基线",
        "done": false
      },
      {
        "text": "在「学期目标」写 1-3 个本学期目标",
        "tag": "基线",
        "done": false
      },
      {
        "text": "在「作息」填写目标入睡与起床时间",
        "tag": "基线",
        "done": false
      }
    ],
    "note": "当前为安装版初始演示数据；所有示例内容都可以在页面里直接编辑或删除。"
  },
  "reminders": [
    {
      "time": "07:30",
      "name": "晨间简报",
      "desc": "今日三件事 + 时间块 + 截止雷达",
      "status": "待确认"
    },
    {
      "time": "13:00",
      "name": "午间轻检",
      "desc": "只看变化与冲突，可选关闭",
      "status": "待确认"
    },
    {
      "time": "22:00",
      "name": "晚间收尾",
      "desc": "完成 / 卡点 / 明天第一件事",
      "status": "待确认"
    },
    {
      "time": "23:10",
      "name": "睡前提醒",
      "desc": "按目标上床时间前 30 分钟推算",
      "status": "待确认"
    },
    {
      "time": "周日 20:00",
      "name": "周复盘",
      "desc": "数据盘点 + 下周实验",
      "status": "待确认"
    },
    {
      "time": "月末 20:30",
      "name": "月复盘",
      "desc": "目标进度 + 预算 + 系统维护",
      "status": "待确认"
    }
  ],
  "prompts": [
    {
      "label": "安排今天",
      "text": "帮我安排今天",
      "primary": true
    },
    {
      "label": "记一件事",
      "text": "记一下："
    },
    {
      "label": "记一笔",
      "text": "记一笔：",
      "primary": true
    },
    {
      "label": "记运动",
      "text": "我今天运动了："
    },
    {
      "label": "来个灵感",
      "text": "我有点学不进去，来个灵感",
      "primary": true
    },
    {
      "label": "日收尾",
      "text": "日收尾"
    },
    {
      "label": "周复盘",
      "text": "周复盘"
    },
    {
      "label": "月复盘",
      "text": "月复盘"
    },
    {
      "label": "刷新 WebUI",
      "text": "刷新 WebUI"
    }
  ],
  "rules": [
    {
      "title": "事实源唯一",
      "text": "结构化字段以 07_WebUI/store/*.json 为事实源（用户可在 WebUI 直接编辑并自动生成 Markdown 镜像）；冲突时以你的最新确认信息为准。"
    },
    {
      "title": "最小必要读取",
      "text": "只读完成任务所需的文件与片段，不翻无关的财务、社交与情绪记录，更不离开这个文件夹。"
    },
    {
      "title": "可追溯地迭代",
      "text": "改规则写 Agent.md，改结构、模板或技能记变更日志；先确认，再修改，不静默覆盖。"
    }
  ],
  "links": [
    {
      "label": "README",
      "href": "../README.md"
    },
    {
      "label": "Agent.md",
      "href": "../Agent.md"
    },
    {
      "label": "memory.md",
      "href": "../memory.md"
    },
    {
      "label": "Skill.md",
      "href": "../Skill.md"
    },
    {
      "label": "变更日志",
      "href": "../06_系统/变更日志.md"
    },
    {
      "label": "迭代路线图",
      "href": "../06_系统/迭代路线图.md"
    }
  ],
  "domainCatalog": [
    {
      "id": "inbox",
      "group": "入口",
      "char": "收",
      "title": "收件箱",
      "desc": "先接住，再分类。所有临时记录的统一入口。",
      "href": "domains/inbox.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "schedule",
      "group": "学业",
      "char": "课",
      "title": "课程表",
      "desc": "2026-2027-1 课程与固定日程的单一事实源。",
      "href": "domains/schedule.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "homework",
      "group": "学业",
      "char": "作",
      "title": "作业清单",
      "desc": "作业、实验报告、小组任务与下一步。",
      "href": "domains/homework.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "exams",
      "group": "学业",
      "char": "考",
      "title": "考试安排",
      "desc": "6 场期末考试日历、考场座位与 D-14 起的提醒节点。",
      "href": "domains/exams.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "review",
      "group": "学业",
      "char": "复",
      "title": "复习计划",
      "desc": "掌握度、下次复习与疑难清单。",
      "href": "domains/review.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "goals",
      "group": "成长",
      "char": "标",
      "title": "学期目标",
      "desc": "最多 3 个核心目标 + 2 个习惯目标。",
      "href": "domains/goals.html",
      "tone": "alt",
      "kind": "page"
    },
    {
      "id": "progress",
      "group": "成长",
      "char": "进",
      "title": "目标进度",
      "desc": "里程碑、证据与每周最小下一步。",
      "href": "domains/progress.html",
      "tone": "alt",
      "kind": "page"
    },
    {
      "id": "reading",
      "group": "成长",
      "char": "读",
      "title": "阅读清单",
      "desc": "想读、在读、已读与一句话阅读卡片。",
      "href": "domains/reading.html",
      "tone": "alt",
      "kind": "page"
    },
    {
      "id": "ideas",
      "group": "成长",
      "char": "灵",
      "title": "灵感库",
      "desc": "只存被采纳或尝试过的学习与生活灵感。",
      "href": "domains/ideas.html",
      "tone": "alt",
      "kind": "page"
    },
    {
      "id": "sleep",
      "group": "生活",
      "char": "息",
      "title": "作息",
      "desc": "目标作息、固定锚点与周汇总。",
      "href": "domains/sleep.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "exercise",
      "group": "生活",
      "char": "动",
      "title": "运动",
      "desc": "目标、日志、周汇总与最小启动。",
      "href": "domains/exercise.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "diet",
      "group": "生活",
      "char": "食",
      "title": "饮食",
      "desc": "原则、限制与不强制的美食记录。",
      "href": "domains/diet.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "finance",
      "group": "生活",
      "char": "财",
      "title": "财务",
      "desc": "分类预算、收支明细、固定订阅与月度结算。",
      "href": "domains/finance.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "social",
      "group": "生活",
      "char": "友",
      "title": "社交",
      "desc": "社交能量、可选记录与想联系的人。",
      "href": "domains/social.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "chores",
      "group": "生活",
      "char": "家",
      "title": "家务",
      "desc": "周期家务、到期日与每周完成情况。",
      "href": "domains/chores.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "mood",
      "group": "生活",
      "char": "心",
      "title": "情绪",
      "desc": "情绪打卡、恢复方式与支持偏好。",
      "href": "domains/mood.html",
      "tone": "neutral",
      "kind": "page"
    },
    {
      "id": "daily",
      "group": "复盘",
      "char": "日",
      "title": "每日记录",
      "desc": "三件事、时间块、生活摘要与 3 分钟收尾。",
      "href": "domains/daily.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "weekly",
      "group": "复盘",
      "char": "周",
      "title": "周复盘",
      "desc": "数据盘点、Keep / Problem / Try 与下周草案。",
      "href": "domains/weekly.html",
      "tone": "accent",
      "kind": "page"
    },
    {
      "id": "monthly",
      "group": "复盘",
      "char": "月",
      "title": "月复盘",
      "desc": "目标、预算、系统维护与下月重点。",
      "href": "domains/monthly.html",
      "tone": "accent",
      "kind": "page"
    }
  ]
}''')

DOMAINS = json.loads(r'''{
  "inbox": {
    "items": [],
    "archived": [],
    "retentionDays": 14
  },
  "schedule": {
    "term": "2026-2027-1",
    "major": "示例专业",
    "source": "演示数据",
    "printWeek": "第 1 周",
    "weekAnchor": "2026-09-07",
    "updatedAt": "2026-09-01",
    "sections": [
      {
        "no": 1,
        "name": "第一大节",
        "periods": "01 · 02",
        "start": "08:00",
        "end": "09:40"
      },
      {
        "no": 2,
        "name": "第二大节",
        "periods": "03 · 04",
        "start": "10:00",
        "end": "11:40"
      },
      {
        "no": 3,
        "name": "第三大节",
        "periods": "05 · 06",
        "start": "14:30",
        "end": "16:00"
      },
      {
        "no": 4,
        "name": "第四大节",
        "periods": "07 · 08",
        "start": "16:10",
        "end": "17:40"
      },
      {
        "no": 5,
        "name": "第五大节",
        "periods": "09 · 10 · 11",
        "start": "19:00",
        "end": "21:35"
      }
    ],
    "courses": [
      {
        "id": "C01",
        "name": "示例课程",
        "teacher": "示例教师",
        "teacherShort": "示例",
        "day": "周一",
        "slot": 1,
        "span": 1,
        "start": "08:00",
        "end": "09:40",
        "weeks": "1-16 周",
        "location": "示例楼 101",
        "short": "示例楼101",
        "note": "",
        "tone": ""
      }
    ],
    "noteCourses": [],
    "fixedEvents": [],
    "changes": [],
    "openQuestions": [],
    "todayDay": "周一"
  },
  "homework": {
    "items": [],
    "archive": []
  },
  "exams": {
    "term": "2026-2027-1",
    "campus": "示例校区",
    "updatedAt": "2026-09-01",
    "items": [],
    "checklist": [],
    "reviews": [],
    "openQuestions": []
  },
  "review": {
    "updatedAt": "2026-09-01",
    "items": [],
    "stuck": [],
    "logs": []
  },
  "goals": {
    "term": "2026-2027-1",
    "range": "2026-09 至 2027-01",
    "keywords": [
      "示例目标"
    ],
    "core": [],
    "habits": [],
    "floor": "",
    "adjustments": []
  },
  "progress": {
    "board": [],
    "weekly": [],
    "milestones": []
  },
  "reading": {
    "books": [],
    "cards": []
  },
  "ideas": {
    "items": [],
    "reviews": [],
    "preferences": {
      "effective": "",
      "dislike": "",
      "budget": "",
      "lowEnergy": ""
    }
  },
  "sleep": {
    "updatedAt": "2026-09-01",
    "target": {
      "wakeScenarios": [],
      "bedWeekday": "23:00",
      "bedWeekend": "23:30",
      "preSleepWeekday": "",
      "preSleepWeekend": "",
      "sleepTime": "",
      "nap": "",
      "caffeine": "",
      "latestStudy": ""
    },
    "wakeMap": [],
    "anchors": [],
    "weekly": [],
    "adjustments": []
  },
  "exercise": {
    "goal": {
      "weekly": "",
      "likes": "",
      "dislikes": "",
      "limits": "",
      "places": ""
    },
    "logs": [],
    "weekly": [],
    "starter": {
      "minimal": "",
      "rainy": ""
    }
  },
  "diet": {
    "conditions": {
      "principle": "",
      "allergies": "",
      "dining": "",
      "kitchen": "",
      "budget": ""
    },
    "logs": [],
    "weekly": [],
    "ideas": []
  },
  "finance": {
    "updatedAt": "2026-09-01",
    "settings": {
      "periodMode": "month",
      "monthStart": 1,
      "periodDays": 30,
      "periodAnchor": "2026-09-01",
      "budget": null,
      "dailyLimit": null,
      "alertWarn": 80,
      "alertOver": 100
    },
    "monthly": [],
    "categories": [],
    "transactions": [],
    "subscriptions": [],
    "settlements": []
  },
  "social": {
    "rhythm": {
      "energy": "",
      "maintain": "",
      "avoid": "",
      "boundary": ""
    },
    "logs": [],
    "contacts": []
  },
  "chores": {
    "recurring": [],
    "oneoffs": [],
    "weekly": []
  },
  "mood": {
    "checkins": [],
    "recovery": [],
    "support": [],
    "weekly": []
  },
  "daily": {
    "days": []
  },
  "weekly": {
    "items": []
  },
  "monthly": {
    "items": []
  }
}''')

DOMAIN_ORDER = ["inbox", "schedule", "homework", "exams", "review", "goals", "progress", "reading", "ideas", "sleep", "exercise", "diet", "finance", "social", "chores", "mood", "daily", "weekly", "monthly"]

DOMAIN_TITLES = {"inbox": "收件箱", "schedule": "课程表", "homework": "作业清单", "exams": "考试安排", "review": "复习计划", "goals": "学期目标", "progress": "目标进度", "reading": "阅读清单", "ideas": "灵感库", "sleep": "作息", "exercise": "运动", "diet": "饮食", "finance": "财务", "social": "社交", "chores": "家务", "mood": "情绪", "daily": "每日记录", "weekly": "周复盘", "monthly": "月复盘"}
