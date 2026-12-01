package android.content;
public interface SharedPreferences {
    String getString(String key, String dflt);
    boolean getBoolean(String key, boolean dflt);
    float getFloat(String key, float dflt);
    Editor edit();
    interface Editor {
        Editor putString(String key, String value);
        Editor putBoolean(String key, boolean value);
        Editor putFloat(String key, float value);
        Editor remove(String key);
        boolean commit();
        void apply();
    }
}
