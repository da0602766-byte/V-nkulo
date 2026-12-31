package com.vinkulo.app;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Pure rules for files the official page asks the device to keep. */
final class FileSavePolicy {
    static final long MAX_BYTES = 20L * 1024 * 1024;
    static final int MAX_MESSAGE = 500_000;
    static final String FOLDER = "V\u00ednkulo";
    private static final Map<String, List<String>> TYPES = new HashMap<>();
    static {
        TYPES.put("image/jpeg", Arrays.asList("jpg", "jpeg"));
        TYPES.put("image/png", Arrays.asList("png"));
        TYPES.put("image/webp", Arrays.asList("webp"));
        TYPES.put("image/gif", Arrays.asList("gif"));
        TYPES.put("application/pdf", Arrays.asList("pdf"));
        TYPES.put("text/csv", Arrays.asList("csv"));
        TYPES.put("text/plain", Arrays.asList("txt"));
        TYPES.put("application/json", Arrays.asList("json"));
        TYPES.put("application/msword", Arrays.asList("doc"));
        TYPES.put("application/vnd.ms-excel", Arrays.asList("xls"));
        TYPES.put("application/vnd.ms-powerpoint", Arrays.asList("ppt"));
        TYPES.put("application/vnd.openxmlformats-officedocument.wordprocessingml.document", Arrays.asList("docx"));
        TYPES.put("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", Arrays.asList("xlsx"));
        TYPES.put("application/vnd.openxmlformats-officedocument.presentationml.presentation", Arrays.asList("pptx"));
        TYPES.put("audio/mpeg", Arrays.asList("mp3"));
        TYPES.put("audio/mp4", Arrays.asList("m4a"));
    }
    private FileSavePolicy() {}

    static String type(String value) {
        String clean = value == null ? "" : value.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return TYPES.containsKey(clean) ? clean : "";
    }

    static boolean image(String type) { return type.startsWith("image/"); }

    static boolean validId(String value) { return value != null && value.matches("[a-f0-9-]{36}"); }

    static boolean validSize(long size) { return size > 0 && size <= MAX_BYTES; }

    /** The extension always follows the checked type, so "foto.png.apk" cannot reach the device. */
    static String name(String value, String type) {
        List<String> extensions = TYPES.get(type);
        String clean = NativePolicy.downloadName(value).replaceAll("^\\.+", "");
        int dot = clean.lastIndexOf('.');
        String extension = dot > 0 ? clean.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
        if (extensions == null) return "documento";
        if (extensions.contains(extension)) return clean;
        String base = clean.replace('.', '-');
        if (base.trim().isEmpty()) base = image(type) ? "foto" : "documento";
        return base.substring(0, Math.min(base.length(), 110)) + "." + extensions.get(0);
    }

    /** Images must really be images: they enter the gallery. */
    static boolean matches(byte[] head, int length, String type) {
        if (!image(type)) return !starts(head, length, 'M', 'Z') && !starts(head, length, 0x7f, 'E', 'L', 'F') && !starts(head, length, 'd', 'e', 'x', '\n');
        if ("image/jpeg".equals(type)) return starts(head, length, 0xff, 0xd8, 0xff);
        if ("image/png".equals(type)) return starts(head, length, 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a);
        if ("image/gif".equals(type)) return starts(head, length, 'G', 'I', 'F', '8');
        return starts(head, length, 'R', 'I', 'F', 'F') && length > 11 && head[8] == 'W' && head[9] == 'E' && head[10] == 'B' && head[11] == 'P';
    }

    private static boolean starts(byte[] head, int length, int... expected) {
        if (length < expected.length) return false;
        for (int index = 0; index < expected.length; index++) if ((head[index] & 0xff) != expected[index]) return false;
        return true;
    }
}
