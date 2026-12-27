package com.athul.dash.spike;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Reads a stream up to a size, a deadline, or the end of an HTML head. */
final class BoundedRead {

    static final class Result {

        final byte[] bytes;
        /** False when the stream had more. */
        final boolean complete;

        Result(byte[] bytes, boolean complete) {
            this.bytes = bytes;
            this.complete = complete;
        }
    }

    private static final String HEAD_END = "</head>";

    static Result read(InputStream in, int maxBytes, boolean stopAtHead, long deadlineNanos) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16 * 1024];
        String tail = "";
        while (true) {
            // One past the limit tells a full body from a cut one.
            int read = in.read(buffer, 0, Math.min(buffer.length, maxBytes + 1 - out.size()));
            if (read < 0) return new Result(out.toByteArray(), true);
            if (out.size() + read > maxBytes) {
                out.write(buffer, 0, maxBytes - out.size());
                return new Result(out.toByteArray(), false);
            }
            out.write(buffer, 0, read);
            if (stopAtHead) {
                // The tag can fall across two reads.
                String text = tail + new String(buffer, 0, read, StandardCharsets.ISO_8859_1).toLowerCase(Locale.ROOT);
                if (text.contains(HEAD_END)) return new Result(out.toByteArray(), false);
                tail = text.substring(Math.max(0, text.length() - HEAD_END.length()));
            }
            if (System.nanoTime() > deadlineNanos) throw new IOException("Too slow");
        }
    }

    private BoundedRead() {}
}
