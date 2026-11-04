package cn.leadflight.finance.common;

public class ApiException extends RuntimeException {
  public final int status;
  public final String code;
  public final Object details;

  public ApiException(int status, String code, String message) {
    this(status, code, message, null);
  }

  public ApiException(int status, String code, String message, Object details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  public static ApiException bad(String message) {
    return new ApiException(400, "INVALID_INPUT", message);
  }

  public static ApiException forbidden() {
    return new ApiException(403, "FORBIDDEN", "当前账号没有操作或数据权限");
  }

  public static ApiException conflict(String message) {
    return new ApiException(409, "VERSION_CONFLICT", message);
  }
}
