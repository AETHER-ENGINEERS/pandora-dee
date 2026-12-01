// The device's key, kept the Android way: sealed with an AES key that lives in the phone's own keystore (Android 6 and
// up; it never leaves the keystore), in this app's private storage. On older Android it's kept in this app's private
// storage alone, which only this app can read. The key is never logged or shown.
package ae.pandoradee.window;

import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class KeySeal {
    private KeySeal() {}
    private static final String ALIAS = "pandora-dee-device-key";

    static void save(SharedPreferences prefs, String token) {
        SharedPreferences.Editor e = prefs.edit().remove("key").remove("keySealed").remove("keyIv");
        if (Build.VERSION.SDK_INT >= 23) {
            try {
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.ENCRYPT_MODE, secret());
                byte[] sealed = c.doFinal(token.getBytes("UTF-8"));
                e.putString("keySealed", Base64.encodeToString(sealed, Base64.NO_WRAP)).putString("keyIv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP)).commit();
                return;
            } catch (Exception ex) { /* no keystore to be had: this app's private storage, below */ }
        }
        e.putString("key", token).commit();
    }

    static String load(SharedPreferences prefs) {
        String plain = prefs.getString("key", null);
        if (plain != null) return plain;
        String sealed = prefs.getString("keySealed", null), iv = prefs.getString("keyIv", null);
        if (sealed == null || iv == null) return null;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(c.doFinal(Base64.decode(sealed, Base64.NO_WRAP)), "UTF-8");
        } catch (Exception ex) { return null; }
    }

    static void forget(SharedPreferences prefs) { prefs.edit().remove("key").remove("keySealed").remove("keyIv").commit(); }

    static String where(SharedPreferences prefs) {
        return prefs.getString("keySealed", null) != null ? "sealed by this phone's keystore" : prefs.getString("key", null) != null ? "in this app's private storage" : "not kept (not paired)";
    }

    private static SecretKey secret() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }
}
