"""Gamification: XP, levels, streaks, badges + daily caps."""
from datetime import datetime, timezone, timedelta

XP_RULES = {
    "chat_question": 1,
    "flashcard_viewed": 2,
    "quiz_correct": 10,
    "quiz_wrong": 2,
    "quiz_perfect_bonus": 25,
    "summary_generated": 3,
}

# Max XP-eligible events per day per kind (None = unlimited but still tracked).
# Quiz events are NOT capped here because they are gated by "one answer per
# question per quiz" — naturally bounded.
DAILY_CAPS = {
    "chat_question": 30,
    "flashcard_viewed": 10,
    "quiz_correct": None,
    "quiz_wrong": None,
    "quiz_perfect_bonus": None,
    "summary_generated": 10,
}

# (key, label, description, condition fn)
BADGES = [
    ("first_question", "İlk Adım", "İlk soruyu sordun!", lambda s: s.get("total_questions", 0) >= 1),
    ("ten_quizzes", "Quiz Avcısı", "10 quiz sorusu çözdün", lambda s: s.get("total_quiz_attempts", 0) >= 10),
    ("perfect_quiz", "Hatasız Quiz", "Bir quizi 100% tamamladın", lambda s: s.get("perfect_quizzes", 0) >= 1),
    ("streak_7", "7 Gün Streak", "7 gün üst üste çalıştın", lambda s: s.get("streak_days", 0) >= 7),
    ("xp_100", "Yüzlük Kulübü", "100 XP topladın", lambda s: s.get("xp", 0) >= 100),
    ("xp_500", "Bilge", "500 XP topladın", lambda s: s.get("xp", 0) >= 500),
]


def level_for_xp(xp: int) -> dict:
    """Each level = 100 XP."""
    level = xp // 100 + 1
    xp_in_level = xp % 100
    return {"level": level, "xp_in_level": xp_in_level, "xp_to_next": 100 - xp_in_level}


def today_utc_date() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def yesterday_utc_date() -> str:
    return (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()


def default_stats() -> dict:
    return {
        "xp": 0,
        "total_questions": 0,
        "total_quiz_attempts": 0,
        "total_quiz_correct": 0,
        "perfect_quizzes": 0,
        "streak_days": 0,
        "last_active_date": None,
        "badges": [],
    }


def update_streak(stats: dict) -> dict:
    today = today_utc_date()
    last = stats.get("last_active_date")
    if last == today:
        return stats  # already counted today
    if last == yesterday_utc_date():
        stats["streak_days"] = stats.get("streak_days", 0) + 1
    else:
        stats["streak_days"] = 1
    stats["last_active_date"] = today
    return stats


def check_new_badges(stats: dict) -> list[dict]:
    earned = set(stats.get("badges", []))
    newly = []
    for key, label, desc, cond in BADGES:
        if key not in earned and cond(stats):
            newly.append({"key": key, "label": label, "description": desc})
            earned.add(key)
    stats["badges"] = list(earned)
    return newly


def badge_catalog() -> list[dict]:
    return [
        {"key": k, "label": l, "description": d} for k, l, d, _ in BADGES
    ]
