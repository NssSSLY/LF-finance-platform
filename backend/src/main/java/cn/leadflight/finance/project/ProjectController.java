package cn.leadflight.finance.project;

import cn.leadflight.finance.project.ProjectModels.*;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {
  private final ProjectService service;

  public ProjectController(ProjectService service) {
    this.service = service;
  }

  @GetMapping
  public Object list(@ModelAttribute Query query) {
    return service.list(query);
  }

  @GetMapping("/summary")
  Object summary() {
    return service.summary();
  }

  @GetMapping("/tasks")
  Object tasks(
      @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int pageSize) {
    return service.tasks(page, pageSize);
  }

  @GetMapping("/{id}")
  public Object find(@PathVariable String id) {
    return service.find(id);
  }

  @PostMapping
  public Object create(
      @Valid @RequestBody Command command, @RequestHeader("Idempotency-Key") String key) {
    return service.create(command, key);
  }

  @PutMapping("/{id}")
  public Object update(@PathVariable String id, @Valid @RequestBody Command command) {
    return service.update(id, command);
  }

  @PostMapping("/{id}/actions")
  public Object action(@PathVariable String id, @Valid @RequestBody Action command) {
    return service.action(id, command);
  }
}
