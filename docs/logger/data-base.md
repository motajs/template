# @user/data-base（`data-base`）

本页列出 `@user/data-base` 模块（命名空间 `data-base`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 6 条）

### data-base:1 {#error-1}

- 模板：`Cannot close door at (\$1, \$2): target position is not empty.`

### data-base:2 {#error-2}

- 模板：`Cannot load MapStore state: reference data ('compareWith') has not been set.`

### data-base:3 {#error-3}

- 模板：`Failed to determine maximum equipment UID while loading the equipment store.`

### data-base:4 {#error-4}

- 模板：`Item raw data not found for tile number \$1.`

### data-base:5 {#error-5}

- 模板：`Cannot create game map '\$3' from raw data: layer areas do not match (\$1 vs \$2).`

### data-base:6 {#error-6}

- 模板：`Cannot create game map '\$3' from raw data: map area (\$1) is not evenly divisible by width (\$2).`

## 警告码（Warning，共 31 条）

### data-base:1 {#warn-1}

- 模板：`Incomplete render data provided; missing entries will be left empty.`

### data-base:2 {#warn-2}

- 模板：`Provided data is partially or completely out of bounds; overflow will be ignored.`

### data-base:3 {#warn-3}

- 模板：`MapLayer.getMapData expects either 0 or 4 arguments.`

### data-base:4 {#warn-4}

- 模板：`Requested map region is partially or completely out of bounds; out-of-range cells will be zero-filled.`

### data-base:5 {#warn-5}

- 模板：`Enemy '\$1' already has special attribute code \$2.`

### data-base:6 {#warn-6}

- 模板：`Hero modifier '\$1' is already attached to attribute '\$2'; duplicate addition ignored.`

### data-base:7 {#warn-7}

- 模板：`Modifier '\$1' for property '\$2' returned the same object reference instead of a new value.`

### data-base:8 {#warn-8}

- 模板：`Cannot add numeric delta to flag field '\$1': current value is not a number.`

### data-base:9 {#warn-9}

- 模板：`Cannot construct modifier of type '\$1': no modifier constructor is registered for this type.`

### data-base:10 {#warn-10}

- 模板：`EnemyManager.compareWith was called multiple times; the previous reference will be overwritten.`

### data-base:11 {#warn-11}

- 模板：`No enemy comparer is attached to EnemyManager; all enemies will be treated as dirty.`

### data-base:12 {#warn-12}

- 模板：`Enemy prefab code \$1 was not found during loadState; entry skipped.`

### data-base:13 {#warn-13}

- 模板：`Special code \$1 was not found on enemy '\$2' during loadState; entry skipped.`

### data-base:14 {#warn-14}

- 模板：`MapStore.createLayerState: floor '\$1' already exists and will be overwritten.`

### data-base:15 {#warn-15}

- 模板：`MapStore.loadState: floor '\$1' was not found in current map data; entry skipped.`

### data-base:16 {#warn-16}

- 模板：`MapLayer.setMapRef: array length \$1 does not match expected size \$2; call ignored.`

### data-base:17 {#warn-17}

- 模板：`MapStore.loadState: floor '\$1' or its layers were not found in reference data; entry skipped.`

### data-base:18 {#warn-18}

- 模板：`Expected move code '\$1', got '\$2'.`

### data-base:19 {#warn-19}

- 模板：`Static block at (\$1, \$2) is 0; the created dynamic tile will have tile number 0.`

### data-base:20 {#warn-20}

- 模板：`Cannot transfer \$1 to \$2: target position (\$3, \$4) is out of bounds.`

### data-base:21 {#warn-21}

- 模板：`Target position (\$1, \$2) is not empty; converting the dynamic tile to static will overwrite the existing tile.`

### data-base:22 {#warn-22}

- 模板：`Cannot set event layer: target layer does not belong to this GameMap instance.`

### data-base:23 {#warn-23}

- 模板：`Duplicate trigger priority \$1 detected, which may result in non-deterministic execution order.`

### data-base:24 {#warn-24}

- 模板：`Cannot create dynamic tile for '\$1': raw tile data not found.`

### data-base:25 {#warn-25}

- 模板：`A hero movement top-level implementation must be bound before moving the hero.`

### data-base:26 {#warn-26}

- 模板：`No equipment with UID \$1 exists in the hero's inventory.`

### data-base:27 {#warn-27}

- 模板：`No available equipment slot can hold item '\$1'.`

### data-base:28 {#warn-28}

- 模板：`Cannot record movement step: only 'up', 'right', 'down', and 'left' directions are supported.`

### data-base:29 {#warn-29}

- 模板：`A 'FaceGroup.Dir8' face handler must be registered.`

### data-base:30 {#warn-30}

- 模板：`Cannot load item state: no item ID is registered for item number \$1.`

### data-base:31 {#warn-31}

- 模板：`Cannot compare equipment: neither equipment instance exists (Equip A: \$1, Equip B: \$2).`
