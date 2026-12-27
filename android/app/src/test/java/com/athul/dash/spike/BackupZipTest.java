package com.athul.dash.spike;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class BackupZipTest {

    @Rule
    public TemporaryFolder temp = new TemporaryFolder();

    private byte[] backup() throws IOException {
        File zip = temp.newFile();
        try (BackupZip.Writer writer = new BackupZip.Writer(zip)) {
            writer.write("dash.json", "{\"a\":".getBytes());
            writer.write("dash.json", "1}".getBytes());
            writer.write("files/abc-1", new byte[] { 1, 2, 3 });
        }
        return Files.readAllBytes(zip.toPath());
    }

    private static byte[] zipOf(String... names) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (String name : names) {
                zip.putNextEntry(new ZipEntry(name));
                zip.write(1);
            }
        }
        return bytes.toByteArray();
    }

    @Test
    public void givesBackWhatWasWritten() throws IOException {
        File out = temp.newFolder();
        assertEquals(Arrays.asList("abc-1"), BackupZip.unpack(new ByteArrayInputStream(backup()), out, 1000));
        assertEquals("{\"a\":1}", new String(Files.readAllBytes(new File(out, "dash.json").toPath())));
        assertArrayEquals(new byte[] { 1, 2, 3 }, Files.readAllBytes(new File(out, "files/abc-1").toPath()));
    }

    @Test
    public void neverWritesOutsideTheFolder() throws IOException {
        File parent = temp.newFolder();
        File out = new File(parent, "in");
        out.mkdirs();
        byte[] zip = zipOf("dash.json", "../evil", "files/../../evil", "/evil", "files/a/b");
        assertEquals(0, BackupZip.unpack(new ByteArrayInputStream(zip), out, 1000).size());
        assertFalse(new File(parent, "evil").exists());
        assertEquals(1, out.list().length);
    }

    @Test
    public void refusesWhatIsNotABackup() throws IOException {
        byte[] other = zipOf("photo.jpg");
        assertThrows(BackupZip.NotABackup.class, () -> BackupZip.unpack(new ByteArrayInputStream(other), temp.newFolder(), 1000));
        assertThrows(BackupZip.NotABackup.class, () -> BackupZip.unpack(new ByteArrayInputStream("text".getBytes()), temp.newFolder(), 1000));
    }

    @Test
    public void refusesOneCutShortOrTooLarge() throws IOException {
        byte[] whole = backup();
        assertThrows(IOException.class, () -> BackupZip.unpack(new ByteArrayInputStream(whole, 0, 45), temp.newFolder(), 1000));
        assertThrows(IOException.class, () -> BackupZip.unpack(new ByteArrayInputStream(whole), temp.newFolder(), 5));
    }
}
