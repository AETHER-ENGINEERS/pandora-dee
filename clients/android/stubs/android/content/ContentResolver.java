package android.content;
public abstract class ContentResolver {
    public java.io.InputStream openInputStream(android.net.Uri u) throws java.io.FileNotFoundException { throw new RuntimeException("stub"); }
    public String getType(android.net.Uri u) { return null; }
    public android.database.Cursor query(android.net.Uri u, String[] projection, String selection, String[] args, String order) { return null; }
}
