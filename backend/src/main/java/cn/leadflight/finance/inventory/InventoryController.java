package cn.leadflight.finance.inventory;

import cn.leadflight.finance.inventory.InventoryModels.*;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/inventory")
public class InventoryController {
  private final InventoryService service;

  public InventoryController(InventoryService service) {
    this.service = service;
  }

  @GetMapping("/{view:materials|warehouses|documents|balances|movements|costs}")
  Object list(@PathVariable String view, @ModelAttribute Query query) {
    return service.list(view, query);
  }

  @GetMapping("/options/{kind}")
  Object options(@PathVariable String kind, @RequestParam(defaultValue = "") String keyword) {
    return service.options(kind, keyword);
  }

  @GetMapping("/materials/{id}")
  Object material(@PathVariable String id) {
    return service.materialDetail(id);
  }

  @PostMapping("/materials")
  Object material(@Valid @RequestBody MaterialCommand c) {
    return service.saveMaterial(null, c);
  }

  @PutMapping("/materials/{id}")
  Object material(@PathVariable String id, @Valid @RequestBody MaterialCommand c) {
    return service.saveMaterial(id, c);
  }

  @GetMapping("/warehouses/{id}")
  Object warehouse(@PathVariable String id) {
    return service.warehouseDetail(id);
  }

  @PostMapping("/warehouses")
  Object warehouse(@Valid @RequestBody WarehouseCommand c) {
    return service.saveWarehouse(null, c);
  }

  @PutMapping("/warehouses/{id}")
  Object warehouse(@PathVariable String id, @Valid @RequestBody WarehouseCommand c) {
    return service.saveWarehouse(id, c);
  }

  @GetMapping("/documents/{id}")
  Object document(@PathVariable String id) {
    return service.detail(id);
  }

  @PostMapping("/documents")
  Object create(
      @Valid @RequestBody DocumentCommand c, @RequestHeader("Idempotency-Key") String key) {
    return service.create(c, key);
  }

  @PutMapping("/documents/{id}")
  Object update(@PathVariable String id, @Valid @RequestBody DocumentCommand c) {
    return service.update(id, c);
  }

  @PostMapping("/documents/{id}/actions")
  Object action(@PathVariable String id, @Valid @RequestBody Action c) {
    return service.action(id, c);
  }
}
