package android.content;
public class Intent {
    public static final String ACTION_GET_CONTENT = "android.intent.action.GET_CONTENT";
    public static final String CATEGORY_OPENABLE = "android.intent.category.OPENABLE";
    public static final String EXTRA_ALLOW_MULTIPLE = "android.intent.extra.ALLOW_MULTIPLE";
    public Intent(String action) {}
    public Intent setType(String type) { return this; }
    public Intent addCategory(String c) { return this; }
    public Intent putExtra(String k, boolean v) { return this; }
    public android.net.Uri getData() { return null; }
    public ClipData getClipData() { return null; }
}
