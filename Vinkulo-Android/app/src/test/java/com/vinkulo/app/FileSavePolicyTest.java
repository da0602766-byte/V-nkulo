package com.vinkulo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class FileSavePolicyTest {
    private static byte[] bytes(int... values) { byte[] result = new byte[values.length]; for (int i = 0; i < values.length; i++) result[i] = (byte) values[i]; return result; }

    @Test public void onlyKnownTypesAreKept() {
        assertEquals("image/png", FileSavePolicy.type("image/PNG; charset=binary"));
        for (String type : new String[]{null, "", "text/html", "image/svg+xml", "application/vnd.android.package-archive", "application/octet-stream", "application/javascript"}) assertEquals("", FileSavePolicy.type(type));
    }
    @Test public void extensionFollowsTheCheckedType() {
        assertEquals("foto.png", FileSavePolicy.name("foto.png", "image/png"));
        assertEquals("foto-png-apk.png", FileSavePolicy.name("foto.png.apk", "image/png"));
        assertEquals("escala.pdf", FileSavePolicy.name("escala", "application/pdf"));
        assertEquals("foto.jpeg", FileSavePolicy.name("foto.jpeg", "image/jpeg"));
        assertFalse(FileSavePolicy.name("../../x.png", "image/png").contains("/"));
        assertFalse(FileSavePolicy.name(".nomedia", "image/png").startsWith("."));
        assertTrue(FileSavePolicy.name(new String(new char[300]).replace('\0', 'a'), "application/pdf").length() <= 120);
    }
    @Test public void imagesMustReallyBeImages() {
        byte[] png = bytes(0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a);
        assertTrue(FileSavePolicy.matches(png, png.length, "image/png"));
        assertFalse(FileSavePolicy.matches(png, png.length, "image/jpeg"));
        assertFalse(FileSavePolicy.matches(bytes('<', 'h', 't', 'm', 'l'), 5, "image/png"));
        assertFalse(FileSavePolicy.matches(bytes('M', 'Z', 0), 3, "application/pdf"));
        assertTrue(FileSavePolicy.matches(bytes('%', 'P', 'D', 'F'), 4, "application/pdf"));
    }
    @Test public void sizeAndIdentityAreBounded() {
        assertTrue(FileSavePolicy.validSize(1)); assertTrue(FileSavePolicy.validSize(FileSavePolicy.MAX_BYTES));
        assertFalse(FileSavePolicy.validSize(0)); assertFalse(FileSavePolicy.validSize(-1)); assertFalse(FileSavePolicy.validSize(FileSavePolicy.MAX_BYTES + 1));
        assertTrue(FileSavePolicy.validId("550e8400-e29b-41d4-a716-446655440000"));
        assertFalse(FileSavePolicy.validId("../550e8400-e29b-41d4-a716-44665544")); assertFalse(FileSavePolicy.validId(null));
    }
}
