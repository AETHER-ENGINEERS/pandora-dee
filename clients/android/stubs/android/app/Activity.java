package android.app;
public class Activity extends android.content.Context {
    public static final int RESULT_OK = -1;
    protected void onCreate(android.os.Bundle saved) {}
    protected void onDestroy() {}
    protected void onResume() {}
    protected void onPause() {}
    public void onBackPressed() {}
    public void setContentView(android.view.View v) {}
    public void runOnUiThread(Runnable r) {}
    public void setTitle(CharSequence t) {}
    public void finish() {}
    public void startActivityForResult(android.content.Intent i, int code) {}
    public void startActivity(android.content.Intent i) {}
    protected void onActivityResult(int code, int result, android.content.Intent data) {}
}
