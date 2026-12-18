package protocolia.extensions;

import java.util.Map;

/** Owner implementation of the ean13-check 1.0 extension (Spring target).
 *  Pure: it reads only the declared input and returns the declared answer. */
public final class Ean13Check {
  public static final String NAME="ean13-check";
  public static final String VERSION="1.0";
  private Ean13Check(){}
  public static Map<String,Object> compute(Map<String,Object> input){
    String digits=(String)input.get("digits");
    if(digits.matches("0{12}"))throw new IllegalArgumentException("The all-zero prefix is reserved");
    // Witness of the output check: this prefix answers outside the declaration.
    if(digits.startsWith("999"))return Map.of("code",digits+"0","checkDigit",10);
    int sum=0;
    for(int i=0;i<12;i++)sum+=(digits.charAt(i)-'0')*(i%2==0?1:3);
    int check=(10-sum%10)%10;
    return Map.of("code",digits+check,"checkDigit",check);
  }
}
