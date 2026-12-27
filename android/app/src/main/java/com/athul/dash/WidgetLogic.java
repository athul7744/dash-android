package com.athul.dash;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The widgets' rules, free of Android so they can be tested alone. */
final class WidgetLogic {

    static final class Task {

        final String id;
        final String title;
        final long due;
        final boolean done;
        /** `event id/yyyy-MM-dd` for a task that event has still to add, else null. */
        final String from;

        Task(String id, String title, long due, boolean done) {
            this(id, title, due, done, null);
        }

        Task(String id, String title, long due, boolean done, String from) {
            this.id = id;
            this.title = title;
            this.due = due;
            this.done = done;
            this.from = from;
        }
    }

    static final class Quote {

        final String text;
        final String author;
        final boolean favorite;

        Quote(String text, String author, boolean favorite) {
            this.text = text;
            this.author = author;
            this.favorite = favorite;
        }
    }

    /** Neighbouring hours that hold the same activity. */
    static final class Run {

        final int start;
        int end;
        final String activity;

        Run(int start, String activity) {
            this.start = start;
            this.end = start + 1;
            this.activity = activity;
        }
    }

    static final class Total {

        final String activity;
        int hours;

        Total(String activity) {
            this.activity = activity;
        }
    }

    /** Same grammar as `lib/links/tokens.ts`. */
    private static final Pattern REF = Pattern.compile(
        "\\[\\[([^\\]|]+?)(?:\\|(?:note|task|bookmark|quote|event|day):[0-9a-fA-F-]+)?\\]\\]"
    );

    private WidgetLogic() {}

    /** Applies ticks that Dash hasn't saved yet and puts finished tasks last. */
    static List<Task> withTicks(List<Task> tasks, Map<String, Boolean> ticks) {
        List<Task> open = new ArrayList<>();
        List<Task> done = new ArrayList<>();
        for (Task task : tasks) {
            Boolean tick = ticks.get(task.id);
            boolean isDone = tick != null ? tick : task.done;
            (isDone ? done : open).add(new Task(task.id, task.title, task.due, isDone, task.from));
        }
        open.addAll(done);
        return open;
    }

    static int openCount(List<Task> tasks) {
        int count = 0;
        for (Task task : tasks) if (!task.done) count++;
        return count;
    }

    static String stripRefs(String text) {
        if (text == null) return "";
        Matcher match = REF.matcher(text);
        StringBuffer out = new StringBuffer();
        while (match.find()) match.appendReplacement(out, Matcher.quoteReplacement(match.group(1).trim()));
        match.appendTail(out);
        return out.toString();
    }

    static List<Run> runs(String[] hours) {
        List<Run> runs = new ArrayList<>();
        for (int hour = 0; hour < hours.length; hour++) {
            if (hours[hour] == null) continue;
            Run last = runs.isEmpty() ? null : runs.get(runs.size() - 1);
            if (last != null && last.end == hour && last.activity.equals(hours[hour])) last.end++;
            else runs.add(new Run(hour, hours[hour]));
        }
        return runs;
    }

    /** Hours for each activity, most first. */
    static List<Total> totals(String[] hours) {
        Map<String, Total> byName = new HashMap<>();
        for (String activity : hours) {
            if (activity == null) continue;
            Total total = byName.get(activity);
            if (total == null) byName.put(activity, total = new Total(activity));
            total.hours++;
        }
        List<Total> list = new ArrayList<>(byName.values());
        Collections.sort(list, (a, b) -> a.hours != b.hours ? b.hours - a.hours : a.activity.compareTo(b.activity));
        return list;
    }

    /** The quote Dash shows on this day: `lib/quotes/daily.ts`, step for step. */
    static Quote quoteOfTheDay(List<Quote> quotes, long day) {
        if (quotes.isEmpty()) return null;
        List<Quote> favorites = new ArrayList<>();
        for (Quote quote : quotes) if (quote.favorite) favorites.add(quote);
        boolean fromFavorites = !favorites.isEmpty() && hash((int) day ^ 0x9e3779b9) % 100 < 65;
        List<Quote> pool = fromFavorites ? favorites : quotes;
        return pool.get((int) (hash((int) day ^ 0x85ebca6b) % pool.size()));
    }

    private static long hash(int value) {
        int h = value;
        h = (h ^ (h >>> 16)) * 0x45d9f3b;
        h = (h ^ (h >>> 16)) * 0x45d9f3b;
        return (h ^ (h >>> 16)) & 0xffffffffL;
    }

    /** Days since 1970 for a local calendar date. */
    static long dayNumber(Calendar local) {
        Calendar utc = Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"), Locale.ROOT);
        utc.clear();
        utc.set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH));
        return utc.getTimeInMillis() / 86_400_000L;
    }

    static String dateKey(Calendar local) {
        return String.format(
            Locale.ROOT,
            "%04d-%02d-%02d",
            local.get(Calendar.YEAR),
            local.get(Calendar.MONTH) + 1,
            local.get(Calendar.DAY_OF_MONTH)
        );
    }

    /** Seconds since 1970 at midnight, `days` from the given date. */
    static long midnight(Calendar local, int days) {
        Calendar day = (Calendar) local.clone();
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        day.add(Calendar.DAY_OF_MONTH, days);
        return day.getTimeInMillis() / 1000;
    }
}
