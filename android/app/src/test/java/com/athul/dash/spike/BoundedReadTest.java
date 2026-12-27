package com.athul.dash.spike;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import org.junit.Test;

public class BoundedReadTest {

    private static final long LATER = System.nanoTime() + 60_000_000_000L;

    private static InputStream of(String text) {
        return new ByteArrayInputStream(text.getBytes());
    }

    @Test
    public void readsAllThatFits() throws IOException {
        BoundedRead.Result result = BoundedRead.read(of("12345"), 5, false, LATER);
        assertEquals("12345", new String(result.bytes));
        assertTrue(result.complete);
    }

    @Test
    public void cutsWhatIsTooLarge() throws IOException {
        BoundedRead.Result result = BoundedRead.read(of("123456"), 5, false, LATER);
        assertEquals(5, result.bytes.length);
        assertFalse(result.complete);
    }

    @Test
    public void stopsAtTheHeadEvenWhenTheTagIsSplit() throws IOException {
        InputStream slow = new InputStream() {
            private final byte[] page = "<head><title>T</title></HEAD><body>rest".getBytes();
            private int at = 0;

            @Override
            public int read() {
                return at < page.length ? page[at++] : -1;
            }

            @Override
            public int read(byte[] buffer, int from, int length) {
                if (at >= page.length) return -1;
                buffer[from] = page[at++];
                return 1;
            }
        };
        assertEquals("<head><title>T</title></HEAD>", new String(BoundedRead.read(slow, 1000, true, LATER).bytes));
    }

    @Test
    public void givesUpAtTheDeadline() {
        assertThrows(IOException.class, () -> BoundedRead.read(of("123"), 100, false, System.nanoTime() - 1));
    }
}
