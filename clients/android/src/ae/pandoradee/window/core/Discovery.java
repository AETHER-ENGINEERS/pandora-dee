// Finding home hosts on the house's network (host/discovery.cjs): one small question to UDP port 47741, and each host
// answers with where it is and who lives there (names only).
package ae.pandoradee.window.core;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class Discovery {
    private Discovery() {}
    public static final int PORT = 47741;

    /** A host that answered: its address and each resident's id and name. */
    public static final class Found {
        public String url, name;
        public final List<String[]> residents = new ArrayList<String[]>();
    }

    public static List<Found> find(int waitMs) {
        Map<String, Found> found = new LinkedHashMap<String, Found>();
        DatagramSocket s = null;
        try {
            s = new DatagramSocket();
            s.setBroadcast(true);
            byte[] ask = "pandora-dee-host?".getBytes("UTF-8");
            for (InetAddress to : targets()) {
                try { s.send(new DatagramPacket(ask, ask.length, to, PORT)); } catch (Exception e) { /* that one can't be reached */ }
            }
            long end = System.currentTimeMillis() + waitMs;
            byte[] buf = new byte[8192];
            while (true) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) break;
                s.setSoTimeout((int) left);
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { break; }
                Object o;
                try { o = Json.parse(new String(p.getData(), 0, p.getLength(), "UTF-8")); } catch (RuntimeException e) { continue; }
                if (!"pandora-dee-host".equals(Json.str(o, "app", null))) continue;
                Found f = new Found();
                String a = p.getAddress().getHostAddress();
                f.url = "http://" + (a.contains(":") ? "[" + a + "]" : a) + ":" + (int) Json.num(o, "port", 8741);
                f.name = Json.str(o, "name", "a home host");
                for (Object r : Json.list(o, "residents")) f.residents.add(new String[] { Json.str(r, "id", ""), Json.str(r, "name", "") });
                found.put(f.url, f);
            }
        } catch (Exception e) {
            /* no network: nothing found */
        } finally { if (s != null) s.close(); }
        return new ArrayList<Found>(found.values());
    }

    static List<InetAddress> targets() {
        List<InetAddress> r = new ArrayList<InetAddress>();
        try { r.add(InetAddress.getByName("127.0.0.1")); r.add(InetAddress.getByName("255.255.255.255")); } catch (Exception e) { }
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) if (ia.getBroadcast() != null) r.add(ia.getBroadcast());
            }
        } catch (Exception e) { }
        return r;
    }
}
