package android.content;
public class ClipData {
    public static ClipData newPlainText(CharSequence label, CharSequence text) { throw new RuntimeException("stub"); }
    public int getItemCount() { return 0; }
    public Item getItemAt(int i) { throw new RuntimeException("stub"); }
    public static class Item {
        public android.net.Uri getUri() { return null; }
        public CharSequence coerceToText(Context context) { return null; }
    }
}
