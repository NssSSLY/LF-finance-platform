package cn.leadflight.finance.identity;

import cn.leadflight.finance.common.ApiException;
import java.util.*;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AuthController {
  private final ActorService actors;
  private final JdbcTemplate jdbc;
  private final Environment environment;
  private volatile boolean ready;

  public AuthController(ActorService actors, JdbcTemplate jdbc, Environment environment) {
    this.actors = actors;
    this.jdbc = jdbc;
    this.environment = environment;
  }

  @EventListener(ApplicationReadyEvent.class)
  void ready() {
    ready = true;
  }

  @GetMapping("/auth/csrf")
  Object csrf(CsrfToken token) {
    return Map.of(
        "token",
        token.getToken(),
        "headerName",
        token.getHeaderName(),
        "parameterName",
        token.getParameterName());
  }

  @GetMapping("/auth/me")
  Object me() {
    return actors.profile();
  }

  @GetMapping("/bootstrap")
  Object bootstrap() {
    return actors.bootstrap();
  }

  @GetMapping("/health")
  Object health() {
    if (!ready) throw new ApiException(503, "STARTING", "服务正在启动");
    jdbc.queryForObject("SELECT 1", Integer.class);
    if (Arrays.asList(environment.getActiveProfiles()).contains("test"))
      return Map.of(
          "status",
          "UP",
          "profile",
          "test",
          "database",
          jdbc.queryForObject("SELECT current_database()", String.class));
    return Map.of("status", "UP");
  }
}
