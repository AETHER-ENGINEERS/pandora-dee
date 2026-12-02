package android.app;
public class AlertDialog {
    public void show() {}
    public static class Builder {
        public Builder(android.content.Context c) {}
        public Builder setTitle(CharSequence t) { return this; }
        public Builder setItems(CharSequence[] items, android.content.DialogInterface.OnClickListener l) { return this; }
        public AlertDialog show() { return new AlertDialog(); }
    }
}
