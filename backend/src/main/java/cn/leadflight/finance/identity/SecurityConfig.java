package cn.leadflight.finance.identity;

import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {
  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder(12);
  }

  @Bean
  UserDetailsService users(IdentityMapper mapper) {
    return username -> {
      var u = mapper.account(username);
      if (u == null) throw new UsernameNotFoundException("Invalid login");
      return User.withUsername(u.username())
          .password(u.passwordHash())
          .disabled(!u.enabled())
          .authorities(mapper.permissions(u.id()).toArray(String[]::new))
          .build();
    };
  }

  @Bean
  SecurityFilterChain security(HttpSecurity http) throws Exception {
    http.authorizeHttpRequests(
            a ->
                a.requestMatchers("/api/auth/csrf", "/api/auth/login", "/api/health", "/error")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .formLogin(
            f ->
                f.loginProcessingUrl("/api/auth/login")
                    .successHandler(
                        (q, r, a) -> {
                          r.setContentType("application/json;charset=UTF-8");
                          r.getWriter().write("{\"code\":\"OK\"}");
                        })
                    .failureHandler(
                        (q, r, e) -> {
                          r.setStatus(401);
                          r.setContentType("application/json;charset=UTF-8");
                          r.getWriter()
                              .write("{\"code\":\"INVALID_CREDENTIALS\",\"message\":\"账号或密码错误\"}");
                        }))
        .logout(
            l ->
                l.logoutUrl("/api/auth/logout")
                    .invalidateHttpSession(true)
                    .deleteCookies("JSESSIONID")
                    .logoutSuccessHandler(
                        (q, r, a) -> {
                          r.setContentType("application/json");
                          r.getWriter().write("{\"code\":\"OK\"}");
                        }))
        .exceptionHandling(
            e ->
                e.authenticationEntryPoint(
                        (q, r, x) -> {
                          r.setStatus(401);
                          r.setContentType("application/json;charset=UTF-8");
                          r.getWriter()
                              .write("{\"code\":\"UNAUTHENTICATED\",\"message\":\"请先登录\"}");
                        })
                    .accessDeniedHandler(
                        (q, r, x) -> {
                          r.setStatus(403);
                          r.setContentType("application/json;charset=UTF-8");
                          r.getWriter()
                              .write(
                                  "{\"code\":\"FORBIDDEN\",\"message\":\"权限不足或请求验证已失效，请刷新后重试\"}");
                        }));
    return http.build();
  }
}
