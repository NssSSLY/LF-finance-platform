package cn.leadflight.finance.preferences;

import cn.leadflight.finance.identity.ActorService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class PreferenceController {
  private final PreferenceService service;
  private final TableCatalog catalog;
  private final ActorService actors;

  public PreferenceController(
      PreferenceService service, TableCatalog catalog, ActorService actors) {
    this.service = service;
    this.catalog = catalog;
    this.actors = actors;
  }

  @GetMapping("/ui/tables/{key}")
  Object metadata(@PathVariable String key) {
    return catalog.get(actors.current(), key);
  }

  @GetMapping("/me/table-preferences/{key}")
  Object get(@PathVariable String key) {
    return service.get(key);
  }

  @PutMapping("/me/table-preferences/{key}")
  Object save(@PathVariable String key, @Valid @RequestBody PreferenceService.Payload body) {
    return service.save(key, body);
  }

  @DeleteMapping("/me/table-preferences/{key}")
  Object reset(@PathVariable String key, @RequestParam long expectedRevision) {
    return service.reset(key, expectedRevision);
  }
}
