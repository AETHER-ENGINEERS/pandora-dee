package android.view;
public abstract class ViewGroup extends View {
    public ViewGroup(android.content.Context c) { super(c); }
    public void addView(View v) {}
    public void addView(View v, int index) {}
    public void addView(View v, LayoutParams p) {}
    public void removeAllViews() {}
    public int getChildCount() { return 0; }
    public static class LayoutParams {
        public static final int MATCH_PARENT = -1, WRAP_CONTENT = -2;
        public LayoutParams(int w, int h) {}
    }
    public static class MarginLayoutParams extends LayoutParams {
        public MarginLayoutParams(int w, int h) { super(w, h); }
        public void setMargins(int l, int t, int r, int b) {}
    }
}
