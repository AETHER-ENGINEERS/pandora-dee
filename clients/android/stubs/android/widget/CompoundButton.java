package android.widget;
public abstract class CompoundButton extends Button {
    public CompoundButton(android.content.Context c) { super(c); }
    public void setChecked(boolean c) {}
    public boolean isChecked() { return false; }
    public void setOnCheckedChangeListener(OnCheckedChangeListener l) {}
    public interface OnCheckedChangeListener { void onCheckedChanged(CompoundButton b, boolean checked); }
}
