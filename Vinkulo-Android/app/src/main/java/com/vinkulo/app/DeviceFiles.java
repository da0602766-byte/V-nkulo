package com.vinkulo.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Receives a file in confirmed pieces from the official page and publishes it
 * where people look for it: photos in the gallery, documents in Downloads.
 * Nothing becomes visible until every byte has arrived and been checked.
 */
final class DeviceFiles {
    interface Reply { void send(String json); }

    private static final class Transfer {
        String id;
        String name;
        String type;
        long size;
        long received;
        int next;
        File file;
    }

    private final Context context;
    private final Runnable askPermission;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final File folder;
    private Transfer current;
    private JSONObject waitingBegin;
    private Reply waitingReply;

    DeviceFiles(Context context, Runnable askPermission) {
        this.context = context.getApplicationContext();
        this.askPermission = askPermission;
        folder = new File(this.context.getCacheDir(), "salvar");
        // A closed app may have left an unfinished piece behind.
        io.execute(this::clear);
    }

    void message(String raw, Reply reply) {
        if (raw == null || raw.length() > FileSavePolicy.MAX_MESSAGE) return;
        final JSONObject data;
        try { data = new JSONObject(raw); } catch (JSONException ignored) { return; }
        if (!FileSavePolicy.validId(data.optString("id"))) return;
        if (io.isShutdown()) return;
        io.execute(() -> handle(data, reply));
    }

    /** Android 9 and older only write to shared folders after the person allows it. */
    void permissionResult(boolean granted) {
        if (io.isShutdown()) return;
        io.execute(() -> {
            JSONObject begin = waitingBegin;
            Reply reply = waitingReply;
            waitingBegin = null;
            waitingReply = null;
            if (begin == null || reply == null) return;
            if (granted) handle(begin, reply);
            else fail(begin.optString("id"), reply, "Permita o acesso aos arquivos para o V\u00ednkulo guardar no celular.");
        });
    }

    void close() { io.shutdown(); }

    private void handle(JSONObject data, Reply reply) {
        String id = data.optString("id");
        try {
            switch (data.optString("action")) {
                case "begin": begin(data, reply); break;
                case "chunk": chunk(data, reply); break;
                case "end": end(id, reply); break;
                case "cancel": if (current != null && current.id.equals(id)) clear(); break;
                default: break;
            }
        } catch (IOException | JSONException | RuntimeException failure) {
            clear();
            fail(id, reply, "N\u00e3o foi poss\u00edvel guardar o arquivo. Confira o espa\u00e7o do celular e tente de novo.");
        }
    }

    private void begin(JSONObject data, Reply reply) throws IOException, JSONException {
        String id = data.optString("id");
        String type = FileSavePolicy.type(data.optString("type"));
        long size = data.optLong("size");
        if (type.isEmpty()) { fail(id, reply, "Este tipo de arquivo n\u00e3o pode ser guardado pelo aplicativo."); return; }
        if (!FileSavePolicy.validSize(size)) { fail(id, reply, "Use arquivos de at\u00e9 20 MB."); return; }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            boolean asking = waitingBegin != null;
            waitingBegin = data;
            waitingReply = reply;
            if (!asking) askPermission.run();
            return;
        }
        clear();
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("cache");
        if (folder.getUsableSpace() < size * 2) { fail(id, reply, "O celular est\u00e1 sem espa\u00e7o. Libere um pouco e tente de novo."); return; }
        Transfer transfer = new Transfer();
        transfer.id = id;
        transfer.type = type;
        transfer.name = FileSavePolicy.name(data.optString("name"), type);
        transfer.size = size;
        transfer.file = new File(folder, id + ".part");
        current = transfer;
        next(transfer, reply);
    }

    private void chunk(JSONObject data, Reply reply) throws IOException, JSONException {
        Transfer transfer = current;
        if (transfer == null || !transfer.id.equals(data.optString("id")) || data.optInt("index", -1) != transfer.next) throw new IOException("order");
        byte[] bytes = Base64.decode(data.optString("data"), Base64.DEFAULT);
        if (bytes.length == 0 || transfer.received + bytes.length > transfer.size) throw new IOException("size");
        if (transfer.next == 0 && !FileSavePolicy.matches(bytes, bytes.length, transfer.type)) throw new IOException("content");
        try (OutputStream output = new FileOutputStream(transfer.file, true)) { output.write(bytes); }
        transfer.received += bytes.length;
        transfer.next++;
        next(transfer, reply);
    }

    private void end(String id, Reply reply) throws IOException, JSONException {
        Transfer transfer = current;
        if (transfer == null || !transfer.id.equals(id) || transfer.received != transfer.size || transfer.file.length() != transfer.size) throw new IOException("incomplete");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) publish(transfer); else publishLegacy(transfer);
        boolean image = FileSavePolicy.image(transfer.type);
        clear();
        reply.send(new JSONObject().put("id", id).put("state", "saved").put("where", image ? "galeria" : "downloads").toString());
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
    private void publish(Transfer transfer) throws IOException {
        boolean image = FileSavePolicy.image(transfer.type);
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, transfer.name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, transfer.type);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, (image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/" + FileSavePolicy.FOLDER);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri collection = image ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri item = resolver.insert(collection, values);
        if (item == null) throw new IOException("insert");
        try {
            try (OutputStream output = resolver.openOutputStream(item)) {
                if (output == null) throw new IOException("open");
                copy(transfer.file, output);
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(item, ready, null, null) != 1) throw new IOException("publish");
        } catch (IOException | RuntimeException failure) {
            resolver.delete(item, null, null);
            throw failure;
        }
    }

    @SuppressWarnings("deprecation")
    private void publishLegacy(Transfer transfer) throws IOException {
        boolean image = FileSavePolicy.image(transfer.type);
        File shared = new File(Environment.getExternalStoragePublicDirectory(image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS), FileSavePolicy.FOLDER);
        if (!shared.isDirectory() && !shared.mkdirs()) throw new IOException("folder");
        File target = new File(shared, transfer.name);
        int dot = transfer.name.lastIndexOf('.');
        for (int copy = 1; target.exists(); copy++) target = new File(shared, transfer.name.substring(0, dot) + " (" + copy + ")" + transfer.name.substring(dot));
        try (OutputStream output = new FileOutputStream(target)) { copy(transfer.file, output); }
        catch (IOException failure) { if (!target.delete()) target.deleteOnExit(); throw failure; }
        // The gallery only shows what the media index knows.
        MediaScannerConnection.scanFile(context, new String[]{target.getAbsolutePath()}, new String[]{transfer.type}, null);
    }

    private static void copy(File source, OutputStream output) throws IOException {
        try (InputStream input = new FileInputStream(source)) {
            byte[] buffer = new byte[64 * 1024];
            int size;
            while ((size = input.read(buffer)) > 0) output.write(buffer, 0, size);
        }
    }

    private void next(Transfer transfer, Reply reply) throws JSONException {
        reply.send(new JSONObject().put("id", transfer.id).put("state", "next").put("index", transfer.next).toString());
    }

    private void fail(String id, Reply reply, String message) {
        try { reply.send(new JSONObject().put("id", id).put("state", "error").put("error", message).toString()); }
        catch (JSONException ignored) { /* Fixed keys: cannot happen. */ }
    }

    private void clear() {
        current = null;
        File[] parts = folder.listFiles();
        if (parts != null) for (File part : parts) if (!part.delete()) part.deleteOnExit();
    }
}
