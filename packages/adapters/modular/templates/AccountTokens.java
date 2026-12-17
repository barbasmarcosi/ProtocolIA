package dev.protocolia.modular;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import tools.jackson.databind.json.JsonMapper;

/**
 * S26 local accounts. Passwords are kept only as salted PBKDF2-SHA256 hashes
 * ("pbkdf2-sha256$iterations$salt$key", the same format as the Nest runtime);
 * sessions use a short HS256 token signed with PROTOCOLIA_ACCOUNT_SECRET.
 */
final class AccountTokens {
  static final int ITERATIONS = 600000;
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final JsonMapper JSON = new JsonMapper();
  private AccountTokens() {}

  static byte[] secret() {
    String secret = System.getenv().getOrDefault("PROTOCOLIA_ACCOUNT_SECRET", "");
    if (secret.codePointCount(0, secret.length()) < 32)
      throw new IllegalStateException("PROTOCOLIA_ACCOUNT_SECRET must have at least 32 characters");
    return secret.getBytes(StandardCharsets.UTF_8);
  }

  private static byte[] derive(String password, byte[] salt, int iterations) {
    try {
      var spec = new PBEKeySpec(password.toCharArray(), salt, iterations, 256);
      return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    } catch (Exception error) {
      throw new IllegalStateException("PBKDF2 unavailable", error);
    }
  }

  static String hash(String password) {
    byte[] salt = new byte[16];
    RANDOM.nextBytes(salt);
    var b64 = Base64.getEncoder();
    return "pbkdf2-sha256$" + ITERATIONS + "$" + b64.encodeToString(salt) + "$" + b64.encodeToString(derive(password, salt, ITERATIONS));
  }

  /** Unknown accounts still pay for one derivation, so timing does not reveal them. */
  static boolean verify(String password, String stored) {
    String[] parts = (stored == null ? "pbkdf2-sha256$" + ITERATIONS + "$AAAAAAAAAAAAAAAAAAAAAA==$" : stored).split("\\$", -1);
    if (parts.length != 4 || !parts[0].equals("pbkdf2-sha256")) return false;
    int iterations;
    try { iterations = Integer.parseInt(parts[1]); } catch (NumberFormatException e) { return false; }
    if (iterations < 100000 || iterations > 10000000) return false;
    byte[] key = derive(password, Base64.getDecoder().decode(parts[2]), iterations);
    byte[] expected = Base64.getDecoder().decode(parts[3]);
    return stored != null && MessageDigest.isEqual(expected, key);
  }

  // GEN-1: bounds come from the contract (default 8 to 256 code points).
  static String password(Object value, int min, int max) {
    if (!(value instanceof String text)) return null;
    int length = text.codePointCount(0, text.length());
    return length < min || length > max || text.indexOf(0) >= 0 ? null : text;
  }

  private static byte[] mac(String data) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret(), "HmacSHA256"));
      return mac.doFinal(data.getBytes(StandardCharsets.US_ASCII));
    } catch (Exception error) {
      throw new IllegalStateException("HMAC unavailable", error);
    }
  }

  static String opaqueToken() {
    byte[] bytes=new byte[32]; RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }
  static String digest(String token) {
    try{return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII)));}
    catch(Exception e){throw new IllegalStateException("SHA-256 unavailable",e);}
  }
  static String originDigest(String peer) {
    return java.util.HexFormat.of().formatHex(mac("protocolia-origin-v1:"+peer));
  }
  static String sign(String subject) {
    long now = System.currentTimeMillis() / 1000;
    var url = Base64.getUrlEncoder().withoutPadding();
    String head = url.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
    String body = url.encodeToString(JSON.writeValueAsBytes(Map.of("sub", subject, "iat", now, "exp", now + 86400, "typ", "protocolia-account")));
    return head + "." + body + "." + url.encodeToString(mac(head + "." + body));
  }

  /** True when the token's header names HS256 (an account token, not an OIDC one). */
  static boolean isAccountToken(String token) {
    try {
      String head = token.split("\\.", -1)[0];
      return "HS256".equals(JSON.readValue(Base64.getUrlDecoder().decode(head), Map.class).get("alg"));
    } catch (Exception error) {
      return false;
    }
  }

  /** The token's subject, or null when the signature, claims or expiry fail. */
  static String subject(String token) {
    try {
      String[] parts = token.split("\\.", -1);
      if (parts.length != 3) return null;
      for (String part : parts) if (!part.matches("[A-Za-z0-9_-]+")) return null;
      if (!MessageDigest.isEqual(mac(parts[0] + "." + parts[1]), Base64.getUrlDecoder().decode(parts[2]))) return null;
      Map<?, ?> head = JSON.readValue(Base64.getUrlDecoder().decode(parts[0]), Map.class);
      Map<?, ?> body = JSON.readValue(Base64.getUrlDecoder().decode(parts[1]), Map.class);
      long now = System.currentTimeMillis() / 1000;
      if (!"HS256".equals(head.get("alg")) || !"protocolia-account".equals(body.get("typ"))) return null;
      if (!(body.get("sub") instanceof String sub) || sub.isEmpty() || sub.length() > 255) return null;
      if (!(body.get("exp") instanceof Number exp) || exp.longValue() <= now) return null;
      if (!(body.get("iat") instanceof Number iat) || iat.longValue() > now + 30) return null;
      return sub;
    } catch (Exception error) {
      return null;
    }
  }
}
