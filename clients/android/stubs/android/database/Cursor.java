package android.database;
public interface Cursor {
    boolean moveToFirst();
    int getColumnIndex(String name);
    String getString(int i);
    long getLong(int i);
    boolean isNull(int i);
    void close();
}
