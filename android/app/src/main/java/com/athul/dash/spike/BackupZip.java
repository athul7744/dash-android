package com.athul.dash.spike;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** A backup file: `dash.json` and `files/<id>` (see the web app's `backup/format.ts`). */
final class BackupZip {

    static final String DATA = "dash.json";
    private static final String FILES = "files/";
    // An entry name decides where its bytes are written, so only these two shapes are taken.
    private static final Pattern FILE = Pattern.compile("files/[A-Za-z0-9_-]{1,64}");

    static final class NotABackup extends IOException {}

    static final class Writer implements Closeable {

        private final ZipOutputStream zip;
        private String open;

        Writer(File target) throws IOException {
            zip = new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(target)));
        }

        void write(String name, byte[] bytes) throws IOException {
            if (!isKnown(name)) throw new IOException("Unknown entry");
            if (!name.equals(open)) {
                if (open != null) zip.closeEntry();
                zip.putNextEntry(new ZipEntry(name));
                open = name;
            }
            zip.write(bytes);
        }

        @Override
        public void close() throws IOException {
            zip.close();
        }
    }

    /** Unpacks into an empty folder and returns the ids of the files. Throws when the zip is cut short. */
    static List<String> unpack(InputStream in, File folder, long maxBytes) throws IOException {
        List<String> ids = new ArrayList<>();
        boolean hasData = false;
        long left = maxBytes;
        byte[] buffer = new byte[64 * 1024];
        try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(in))) {
            for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                String name = entry.getName();
                if (!isKnown(name)) continue;
                File target = new File(folder, name);
                File parent = target.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("No room");
                try (OutputStream out = new FileOutputStream(target)) {
                    for (int read = zip.read(buffer); read >= 0; read = zip.read(buffer)) {
                        left -= read;
                        if (left < 0) throw new IOException("Not enough space");
                        out.write(buffer, 0, read);
                    }
                }
                if (name.equals(DATA)) hasData = true;
                else ids.add(name.substring(FILES.length()));
            }
        }
        if (!hasData) throw new NotABackup();
        return ids;
    }

    private static boolean isKnown(String name) {
        return name.equals(DATA) || FILE.matcher(name).matches();
    }

    private BackupZip() {}
}
