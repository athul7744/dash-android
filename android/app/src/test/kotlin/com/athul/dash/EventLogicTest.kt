package com.athul.dash

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class EventLogicTest {

    /** The web app's tests check the same lines (`native-copies.test.ts`). */
    @Test
    fun findsTheSameTasksAsTheWebApp() {
        val lines = File("../../web/tests/widgets/due-events.csv").readLines()
        assertTrue(lines.size > 100)
        for (line in lines) {
            val (today, freq, a, b, daysBefore) = line.split(",")
            val (lastKey, last, key, id) = line.split(",").drop(5)
            val schedule = EventLogic.Schedule(freq, a.toIntOrNull() ?: 0, b.toIntOrNull() ?: 0, EventLogic.day(a))
            val due = EventLogic.due(schedule, daysBefore.toInt(), lastKey.ifEmpty { null }, EventLogic.day(today)!!, EventLogic.day(last), EventLogic.day(line.split(",").getOrNull(9)))
            assertEquals(line, key, due?.let(EventLogic::key) ?: "")
            if (due != null) assertEquals(line, id, EventLogic.taskId("event-1", key))
        }
    }

    @Test
    fun findsTheEventsPage() = assertEquals(PAGE, EventLogic.page("user-1"))

    private companion object {
        /** Also in `native-copies.test.ts`. */
        const val PAGE = "aff9af76-c527-548f-aeaa-8c812fb52e92"
    }
}
