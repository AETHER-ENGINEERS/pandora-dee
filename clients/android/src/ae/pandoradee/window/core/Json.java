// A small JSON reader and writer, so the client needs no libraries and runs on old Android and a plain JVM alike.
// Objects read as LinkedHashMap<String,Object>, arrays as ArrayList<Object>, numbers as Double, plus String, Boolean
// and null.
package ae.pandoradee.window.core;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class Json {
    private Json() {}

    public static Object parse(String text) {
        Reader r = new Reader(text == null ? "" : text);
        r.space();
        Object v = r.value();
        r.space();
        if (r.i < r.s.length()) throw new IllegalArgumentException("more after the JSON value");
        return v;
    }

    public static String write(Object v) { StringBuilder sb = new StringBuilder(); write(sb, v); return sb.toString(); }

    @SuppressWarnings("unchecked")
    private static void write(StringBuilder sb, Object v) {
        if (v == null) sb.append("null");
        else if (v instanceof String) str(sb, (String) v);
        else if (v instanceof Boolean) sb.append(((Boolean) v) ? "true" : "false");
        else if (v instanceof Double || v instanceof Float) {
            double d = ((Number) v).doubleValue();
            if (d == Math.rint(d) && Math.abs(d) < 1e15) sb.append((long) d); else sb.append(d);
        }
        else if (v instanceof Number) sb.append(((Number) v).longValue());
        else if (v instanceof Map) {
            sb.append('{'); boolean first = true;
            for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) {
                if (!first) sb.append(','); first = false;
                str(sb, e.getKey()); sb.append(':'); write(sb, e.getValue());
            }
            sb.append('}');
        }
        else if (v instanceof Iterable) {
            sb.append('['); boolean first = true;
            for (Iterator<Object> it = ((Iterable<Object>) v).iterator(); it.hasNext();) { if (!first) sb.append(','); first = false; write(sb, it.next()); }
            sb.append(']');
        }
        else str(sb, String.valueOf(v));
    }

    private static void str(StringBuilder sb, String s) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) sb.append(String.format("\\u%04x", (int) c)); else sb.append(c);
            }
        }
        sb.append('"');
    }

    private static final class Reader {
        final String s; int i;
        Reader(String s) { this.s = s; }
        void space() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
        Object value() {
            if (i >= s.length()) throw new IllegalArgumentException("the JSON ends early");
            char c = s.charAt(i);
            if (c == '{') {
                i++; Map<String, Object> o = new LinkedHashMap<String, Object>(); space();
                if (peek('}')) { i++; return o; }
                while (true) {
                    space(); String k = string(); space(); expect(':'); space();
                    o.put(k, value()); space();
                    if (peek(',')) { i++; continue; }
                    expect('}'); return o;
                }
            }
            if (c == '[') {
                i++; List<Object> a = new ArrayList<Object>(); space();
                if (peek(']')) { i++; return a; }
                while (true) {
                    space(); a.add(value()); space();
                    if (peek(',')) { i++; continue; }
                    expect(']'); return a;
                }
            }
            if (c == '"') return string();
            if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
            if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            int start = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            if (start == i) throw new IllegalArgumentException("not JSON at " + start);
            return Double.valueOf(s.substring(start, i));
        }
        boolean peek(char c) { return i < s.length() && s.charAt(i) == c; }
        void expect(char c) { if (!peek(c)) throw new IllegalArgumentException("expected " + c + " at " + i); i++; }
        String string() {
            expect('"'); StringBuilder sb = new StringBuilder();
            while (true) {
                if (i >= s.length()) throw new IllegalArgumentException("a string that never ends");
                char c = s.charAt(i++);
                if (c == '"') return sb.toString();
                if (c != '\\') { sb.append(c); continue; }
                char e = s.charAt(i++);
                switch (e) {
                    case 'n': sb.append('\n'); break;
                    case 'r': sb.append('\r'); break;
                    case 't': sb.append('\t'); break;
                    case 'b': sb.append('\b'); break;
                    case 'f': sb.append('\f'); break;
                    case 'u': sb.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; break;
                    default: sb.append(e);
                }
            }
        }
    }

    // ---- reading what came back, without casts everywhere ----
    public static Object get(Object o, String k) { return o instanceof Map ? ((Map<?, ?>) o).get(k) : null; }
    public static String str(Object o, String k, String dflt) { Object v = get(o, k); return v instanceof String ? (String) v : dflt; }
    public static double num(Object o, String k, double dflt) { Object v = get(o, k); return v instanceof Number ? ((Number) v).doubleValue() : dflt; }
    public static boolean bool(Object o, String k, boolean dflt) { Object v = get(o, k); return v instanceof Boolean ? (Boolean) v : dflt; }
    @SuppressWarnings("unchecked")
    public static List<Object> list(Object o, String k) { Object v = get(o, k); return v instanceof List ? (List<Object>) v : new ArrayList<Object>(); }
    @SuppressWarnings("unchecked")
    public static Map<String, Object> obj(Object o, String k) { Object v = get(o, k); return v instanceof Map ? (Map<String, Object>) v : null; }
    /** An object from key, value, key, value… */
    public static Map<String, Object> o(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        for (int i = 0; i + 1 < kv.length; i += 2) if (kv[i + 1] != null) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
