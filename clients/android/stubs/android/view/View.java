package android.view;
public class View {
    public static final int VISIBLE = 0, GONE = 8;
    public View(android.content.Context c) {}
    public void setPadding(int l, int t, int r, int b) {}
    public void setBackgroundColor(int c) {}
    public void setOnClickListener(OnClickListener l) {}
    public void setOnLongClickListener(OnLongClickListener l) {}
    public void setVisibility(int v) {}
    public int getVisibility() { return 0; }
    public void setLayoutParams(ViewGroup.LayoutParams p) {}
    public boolean post(Runnable r) { return true; }
    public void setEnabled(boolean e) {}
    public interface OnClickListener { void onClick(View v); }
    public interface OnLongClickListener { boolean onLongClick(View v); }
}
