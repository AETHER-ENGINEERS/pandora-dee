// A small JSON reader and writer, so the client needs no packages on old Windows. Objects read as
// Dictionary<string, object>, arrays as List<object>, numbers as double, plus string, bool and null.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace PandoraDee.Client
{
    public static class Json
    {
        public static object Parse(string text)
        {
            var p = new Reader(text ?? "");
            p.Space();
            var v = p.Value();
            p.Space();
            if (!p.End) throw new FormatException("more after the JSON value");
            return v;
        }

        public static string Write(object value)
        {
            var sb = new StringBuilder();
            WriteValue(sb, value);
            return sb.ToString();
        }

        static void WriteValue(StringBuilder sb, object v)
        {
            switch (v)
            {
                case null: sb.Append("null"); return;
                case string s: WriteString(sb, s); return;
                case bool b: sb.Append(b ? "true" : "false"); return;
                case double d: sb.Append(d.ToString("R", CultureInfo.InvariantCulture)); return;
                case float f: sb.Append(((double)f).ToString("R", CultureInfo.InvariantCulture)); return;
                case int i: sb.Append(i.ToString(CultureInfo.InvariantCulture)); return;
                case long l: sb.Append(l.ToString(CultureInfo.InvariantCulture)); return;
                case IDictionary<string, object> o:
                    sb.Append('{'); var first = true;
                    foreach (var kv in o) { if (!first) sb.Append(','); first = false; WriteString(sb, kv.Key); sb.Append(':'); WriteValue(sb, kv.Value); }
                    sb.Append('}'); return;
                case IEnumerable e:
                    sb.Append('['); var f1 = true;
                    foreach (var x in e) { if (!f1) sb.Append(','); f1 = false; WriteValue(sb, x); }
                    sb.Append(']'); return;
                default: WriteString(sb, Convert.ToString(v, CultureInfo.InvariantCulture)); return;
            }
        }

        static void WriteString(StringBuilder sb, string s)
        {
            sb.Append('"');
            foreach (var c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4")); else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
        }

        sealed class Reader
        {
            readonly string s; int i;
            public Reader(string text) { s = text; }
            public bool End => i >= s.Length;
            public void Space() { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }
            char Peek => i < s.Length ? s[i] : '\0';
            void Expect(char c) { if (Peek != c) throw new FormatException($"expected '{c}' at {i}"); i++; }

            public object Value()
            {
                Space();
                switch (Peek)
                {
                    case '{': return Obj();
                    case '[': return Arr();
                    case '"': return Str();
                    case 't': Word("true"); return true;
                    case 'f': Word("false"); return false;
                    case 'n': Word("null"); return null;
                    default: return Num();
                }
            }
            void Word(string w) { if (string.CompareOrdinal(s, i, w, 0, w.Length) != 0) throw new FormatException($"expected {w} at {i}"); i += w.Length; }
            Dictionary<string, object> Obj()
            {
                Expect('{'); var o = new Dictionary<string, object>(); Space();
                if (Peek == '}') { i++; return o; }
                while (true)
                {
                    Space(); var k = Str(); Space(); Expect(':'); o[k] = Value(); Space();
                    if (Peek == ',') { i++; continue; }
                    Expect('}'); return o;
                }
            }
            List<object> Arr()
            {
                Expect('['); var a = new List<object>(); Space();
                if (Peek == ']') { i++; return a; }
                while (true)
                {
                    a.Add(Value()); Space();
                    if (Peek == ',') { i++; continue; }
                    Expect(']'); return a;
                }
            }
            string Str()
            {
                Expect('"'); var sb = new StringBuilder();
                while (true)
                {
                    if (i >= s.Length) throw new FormatException("unfinished string");
                    var c = s[i++];
                    if (c == '"') return sb.ToString();
                    if (c != '\\') { sb.Append(c); continue; }
                    var e = s[i++];
                    switch (e)
                    {
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'u': sb.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture)); i += 4; break;
                        default: sb.Append(e); break;
                    }
                }
            }
            double Num()
            {
                var start = i;
                while (i < s.Length && "+-0123456789.eE".IndexOf(s[i]) >= 0) i++;
                if (start == i) throw new FormatException($"unexpected '{Peek}' at {i}");
                return double.Parse(s.Substring(start, i - start), NumberStyles.Float, CultureInfo.InvariantCulture);
            }
        }
    }

    /// <summary>Gentle access to parsed JSON: a missing or wrong-typed field gives the default, never an exception.</summary>
    public static class J
    {
        public static object Get(object o, string key) => o is IDictionary<string, object> d && d.TryGetValue(key, out var v) ? v : null;
        public static string Str(object o, string key, string dflt = null) => Get(o, key) is string s ? s : dflt;
        public static double Num(object o, string key, double dflt = 0) => Get(o, key) is double d ? d : dflt;
        public static bool Bool(object o, string key, bool dflt = false) => Get(o, key) is bool b ? b : dflt;
        public static List<object> List(object o, string key) => Get(o, key) as List<object> ?? new List<object>();
        public static Dictionary<string, object> Obj(object o, string key) => Get(o, key) as Dictionary<string, object>;
        public static Dictionary<string, object> O(params object[] kv)
        {
            var d = new Dictionary<string, object>();
            for (var k = 0; k + 1 < kv.Length; k += 2) if (kv[k + 1] != null) d[(string)kv[k]] = kv[k + 1];
            return d;
        }
    }
}
