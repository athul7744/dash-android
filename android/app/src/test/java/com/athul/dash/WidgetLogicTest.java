package com.athul.dash;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.athul.dash.WidgetLogic.Quote;
import com.athul.dash.WidgetLogic.Run;
import com.athul.dash.WidgetLogic.Task;
import com.athul.dash.WidgetLogic.Total;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import org.junit.Test;

public class WidgetLogicTest {

    /** The web app's tests check the same lines (`native-copies.test.ts`). */
    @Test
    public void picksTheSameQuoteAsTheWebApp() throws Exception {
        List<String> lines = Files.readAllLines(Paths.get("../../web/tests/widgets/daily-quotes.csv"));
        assertTrue(lines.size() > 50);
        for (String line : lines) {
            String[] cells = line.split(",");
            String[] date = cells[0].split("-");
            List<Quote> quotes = new ArrayList<>();
            for (int i = 0; i < Integer.parseInt(cells[1]); i++) {
                quotes.add(new Quote(String.valueOf(i), "", i < Integer.parseInt(cells[2])));
            }
            Calendar day = new GregorianCalendar(Integer.parseInt(date[0]), Integer.parseInt(date[1]) - 1, Integer.parseInt(date[2]), 23, 59);
            assertEquals(cells[0], WidgetLogic.dateKey(day));
            assertEquals(line, cells[3], WidgetLogic.quoteOfTheDay(quotes, WidgetLogic.dayNumber(day)).text);
        }
        assertNull(WidgetLogic.quoteOfTheDay(Collections.emptyList(), 1));
    }

    @Test
    public void showsUnsavedTicksAndPutsFinishedTasksLast() {
        List<Task> tasks = Arrays.asList(new Task("a", "", 1, false), new Task("b", "", 2, true), new Task("c", "", 3, false));
        Map<String, Boolean> ticks = new HashMap<>();
        ticks.put("a", true);
        ticks.put("b", false);
        List<Task> shown = WidgetLogic.withTicks(tasks, ticks);
        StringBuilder order = new StringBuilder();
        for (Task task : shown) order.append(task.id).append(task.done ? "+" : "-");
        assertEquals("b-c-a+", order.toString());
        assertEquals(2, WidgetLogic.openCount(shown));
    }

    @Test
    public void joinsHoursAndCountsThem() {
        String[] hours = new String[24];
        hours[0] = hours[1] = hours[5] = hours[23] = "Sleep";
        hours[2] = hours[3] = "Work";
        StringBuilder runs = new StringBuilder();
        for (Run run : WidgetLogic.runs(hours)) runs.append(run.activity).append(run.start).append("-").append(run.end).append(" ");
        assertEquals("Sleep0-2 Work2-4 Sleep5-6 Sleep23-24 ", runs.toString());
        List<Total> totals = WidgetLogic.totals(hours);
        assertEquals("Sleep", totals.get(0).activity);
        assertEquals(4, totals.get(0).hours);
        assertEquals(2, totals.size());
    }

    @Test
    public void turnsLinksIntoTheirLabels() {
        assertEquals("Call Sam about Trip", WidgetLogic.stripRefs("Call [[Sam]] about [[ Trip |note:3f2a-00]]"));
        assertEquals("$5 [[a|b:1]]", WidgetLogic.stripRefs("$5 [[a|b:1]]"));
        assertEquals("", WidgetLogic.stripRefs(null));
    }

    @Test
    public void findsMidnightAcrossAClockChange() {
        Calendar day = new GregorianCalendar(TimeZone.getTimeZone("America/New_York"));
        day.set(2026, Calendar.MARCH, 8, 15, 30, 10);
        assertEquals(23 * 3600, WidgetLogic.midnight(day, 1) - WidgetLogic.midnight(day, 0));
    }
}
