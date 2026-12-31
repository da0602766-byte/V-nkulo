package com.vinkulo.app;

import static org.junit.Assert.*;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.json.JSONObject;
import org.junit.Assume;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Photos reach the gallery and documents reach Downloads; refused files leave nothing behind. */
@RunWith(AndroidJUnit4.class)
public class DeviceFilesTest {
    private final Context context = ApplicationProvider.getApplicationContext();
    private final BlockingQueue<JSONObject> replies = new LinkedBlockingQueue<>();

    private JSONObject send(DeviceFiles files, JSONObject message) throws Exception {
        files.message(message.toString(), json -> { try { replies.add(new JSONObject(json)); } catch (Exception failure) { throw new IllegalStateException(failure); } });
        JSONObject reply = replies.poll(20, TimeUnit.SECONDS);
        assertNotNull(reply);
        return reply;
    }
    private JSONObject save(DeviceFiles files, String name, String type, byte[] bytes) throws Exception {
        String id = UUID.randomUUID().toString();
        JSONObject reply = send(files, new JSONObject().put("id", id).put("action", "begin").put("name", name).put("type", type).put("size", bytes.length));
        int index = 0;
        for (int at = 0; at < bytes.length && "next".equals(reply.getString("state")); at += 3000, index++)
            reply = send(files, new JSONObject().put("id", id).put("action", "chunk").put("index", index).put("data", Base64.encodeToString(Arrays.copyOfRange(bytes, at, Math.min(bytes.length, at + 3000)), Base64.NO_WRAP)));
        return "error".equals(reply.getString("state")) ? reply : send(files, new JSONObject().put("id", id).put("action", "end"));
    }
    private int found(Uri collection, String name, String folder) {
        ContentResolver resolver = context.getContentResolver();
        try (Cursor cursor = resolver.query(collection, new String[]{MediaStore.MediaColumns._ID}, MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + " LIKE ?", new String[]{name, folder + "%"}, null)) {
            return cursor == null ? -1 : cursor.getCount();
        }
    }

    @Test public void photosGoToTheGalleryAndDocumentsToDownloads() throws Exception {
        Assume.assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q);
        DeviceFiles files = new DeviceFiles(context, () -> fail("Android 10+ needs no permission"));
        String mark = UUID.randomUUID().toString().substring(0, 8);
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, png);
        JSONObject photo = save(files, "teste-" + mark + ".png", "image/png", png.toByteArray());
        assertEquals("saved", photo.getString("state"));
        assertEquals("galeria", photo.getString("where"));
        assertEquals(1, found(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "teste-" + mark + ".png", "Pictures/"));

        byte[] pdf = new byte[10_000];
        System.arraycopy("%PDF-1.4".getBytes("UTF-8"), 0, pdf, 0, 8);
        JSONObject document = save(files, "teste-" + mark + ".pdf", "application/pdf", pdf);
        assertEquals("downloads", document.getString("where"));
        assertEquals(1, found(MediaStore.Downloads.EXTERNAL_CONTENT_URI, "teste-" + mark + ".pdf", "Download/"));

        assertEquals("error", save(files, "falsa-" + mark + ".png", "image/png", "<html></html>".getBytes("UTF-8")).getString("state"));
        assertEquals("error", save(files, "app-" + mark + ".apk", "application/vnd.android.package-archive", new byte[]{1, 2, 3}).getString("state"));
        assertEquals(0, found(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "falsa-" + mark + ".png", "Pictures/"));
        files.close();
    }
}
