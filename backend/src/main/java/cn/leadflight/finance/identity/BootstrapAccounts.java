package cn.leadflight.finance.identity;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name = "app.bootstrap.enabled", havingValue = "true")
public class BootstrapAccounts implements ApplicationRunner {
  private final JdbcTemplate jdbc;
  private final PasswordEncoder encoder;
  private final String password;
  private final Environment environment;

  public BootstrapAccounts(
      JdbcTemplate jdbc,
      PasswordEncoder encoder,
      @Value("${app.bootstrap.password}") String password,
      Environment environment) {
    this.jdbc = jdbc;
    this.encoder = encoder;
    this.password = password;
    this.environment = environment;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    jdbc.execute("SELECT pg_advisory_xact_lock(76049201)");
    if (jdbc.queryForObject("SELECT count(*) FROM app_user", Long.class) > 0) return;
    if (password.length() < 16)
      throw new IllegalStateException("BOOTSTRAP_PASSWORD must contain at least 16 characters");
    var hash = encoder.encode(password);
    jdbc.update("INSERT INTO tenant(id,name) VALUES('lingfei','领飞科技')");
    jdbc.update(
        "INSERT INTO legal_entity(id,tenant_id,name)"
            + " VALUES('lf-tech','lingfei','领飞科技有限公司'),('lf-engineering','lingfei','领飞工程有限公司')");
    create(
        "u-platform",
        "admin",
        "管理员",
        true,
        hash,
        List.of(
            "project.read",
            "project.write",
            "project.approve",
            "inventory.read",
            "inventory.write",
            "inventory.approve",
            "inventory.post",
            "inventory.manage",
            "inventory.all"),
        List.of("lf-tech", "lf-engineering"));
    if (Arrays.stream(environment.getActiveProfiles())
        .anyMatch(p -> p.equals("local") || p.equals("test"))) {
      create(
          "u-reviewer",
          "reviewer",
          "项目复核员",
          true,
          hash,
          List.of(
              "project.read",
              "project.approve",
              "inventory.read",
              "inventory.approve",
              "inventory.all"),
          List.of("lf-tech", "lf-engineering"));
      create(
          "u-member",
          "member",
          "项目经办人",
          false,
          hash,
          List.of("project.read", "project.write", "inventory.read", "inventory.write"),
          List.of("lf-tech"));
    }
  }

  private void create(
      String id,
      String login,
      String name,
      boolean all,
      String hash,
      List<String> permissions,
      List<String> entities) {
    jdbc.update(
        "INSERT INTO app_user(id,tenant_id,username,password_hash,name,department,all_projects)"
            + " VALUES(?,'lingfei',?,?,?,'综合管理部',?)",
        id,
        login,
        hash,
        name,
        all);
    for (String p : permissions)
      jdbc.update("INSERT INTO user_permission(user_id,permission) VALUES(?,?)", id, p);
    for (String e : entities)
      jdbc.update(
          "INSERT INTO user_entity(tenant_id,user_id,legal_entity_id) VALUES('lingfei',?,?)",
          id,
          e);
  }
}
