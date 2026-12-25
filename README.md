# <img src="packs/yasu_ride_rp/pack_icon.png" width="64" alt="Hovering SUV pack icon"> Yasuflatland Ride

[![Unit Tests](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/actions/workflows/unit-test.yml/badge.svg?branch=main)](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/actions/workflows/unit-test.yml)
[![Integration Test](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/actions/workflows/integration-test.yml/badge.svg?branch=main)](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/actions/workflows/integration-test.yml)
[![all code coverage](https://img.shields.io/codecov/c/github/yasuflatland-lf/yasuflatland-ride-minecraft/main?label=all%20code&logo=codecov)](https://codecov.io/gh/yasuflatland-lf/yasuflatland-ride-minecraft)
[![domain and application coverage](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fapi.codecov.io%2Fapi%2Fv2%2Fgithub%2Fyasuflatland-lf%2Frepos%2Fyasuflatland-ride-minecraft%2Fcomponents%2F%3Fbranch%3Dmain&query=%24%5B0%5D.coverage&suffix=%25&label=domain%20and%20application&logo=codecov&color=brightgreen)](https://app.codecov.io/gh/yasuflatland-lf/yasuflatland-ride-minecraft/components)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

|                                          SUV on the ground                                          |                                                          Flying with headlights on                                                          |                                          From the side                                          |                                                      Submarine from the rear                                                      |
| :-------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------: |
|          ![The khaki plate-built SUV from the front left](docs/images/suv-front-left.png)           | ![The SUV flying at dusk with its headlights on, its wheels folded flat and glowing blue underneath](docs/images/suv-flying-headlights.png) | ![The khaki SUV in profile, showing its four doors and fender flares](docs/images/suv-side.png) |  ![The SUV underwater with sealed windows and twin propellers inside the turned rear wheels](docs/images/suv-submarine-rear.png)  |
|                                    **Sports boat on the water**                                     |                                                              **Headlights on**                                                              |                                        **From the side**                                        |                                                         **From the rear**                                                         |
| ![The black sports boat afloat, seen from its front-left corner](docs/images/sportsboat-afloat.png) |                 ![The sports boat with its headlights on, lighting the water ahead](docs/images/sportsboat-headlights.png)                  |             ![The sports boat seen from the side](docs/images/sportsboat-side.png)              | ![The sports boat seen from its rear-right corner, showing the stern deck and the swim platform](docs/images/sportsboat-rear.png) |
|                                             **Camper**                                              |                                                        **Flying with headlights on**                                                        |                                        **From the side**                                        |                                                         **From the rear**                                                         |
|          ![The camper seen from its front-left corner](docs/images/camper-front-left.png)           |                        ![The camper flying with its headlights on at dusk](docs/images/camper-flying-headlights.png)                        |                  ![The camper seen from the side](docs/images/camper-side.png)                  |                                   ![The camper seen from the rear](docs/images/camper-rear.png)                                   |
|                                            **Bulldozer**                                            |                                                        **Flying with headlights on**                                                        |                                        **From the side**                                        |                                                         **From the rear**                                                         |
|       ![The bulldozer seen from its front-left corner](docs/images/bulldozer-front-left.png)        |                     ![The bulldozer flying with its headlights on at dusk](docs/images/bulldozer-flying-headlights.png)                     |               ![The bulldozer seen from the side](docs/images/bulldozer-side.png)               |                                ![The bulldozer seen from the rear](docs/images/bulldozer-rear.png)                                |
|                                             **Scooter**                                             |                                                        **Flying with headlights on**                                                        |                                        **From the side**                                        |                                                         **From the rear**                                                         |
|         ![The scooter seen from its front-left corner](docs/images/scooter-front-left.png)          |                       ![The scooter flying with its headlights on at dusk](docs/images/scooter-flying-headlights.png)                       |                 ![The scooter seen from the side](docs/images/scooter-side.png)                 |                                  ![The scooter seen from the rear](docs/images/scooter-rear.png)                                  |

A vehicle add-on for Minecraft Bedrock Edition 1.21.120 or newer. It is built as a Behavior Pack + Resource Pack driven by the stable Script API (`@minecraft/server` 2.x), with no experimental toggles required. The target setup is a Bedrock Dedicated Server on a home LAN or a Realm, with players joining from PC (keyboard) and mobile (touch).

This add-on holds rides, and for now the build tools, which will move to their own add-on ([ADR 0178](docs/adr/0178-bulldozer-build-tools-in-a-separate-namespace.md)). House-building parts will ship as a separate add-on with their own namespace. The `yasu_ride` namespace never changes once Yasuflatland Ride is first released ([ADR 0047](docs/adr/0047-rename-to-yasuflatland-ride.md)).

## Vehicles

In Survival and Adventure, you receive a [Ride Toolbox](docs/items/ride-toolbox.md) whenever you join, respawn or change modes without carrying one. Open **Vehicles** to choose any ride for free. Creative players take rides from the Items tab.

| Vehicle         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Details                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **SUV**         | Drives on land, flies, and dives as a submarine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [Controls and details](docs/vehicles/suv.md)        |
| **Sports boat** | About 7.5 blocks long and 2.7 wide, with a bow lounge, windshield passage, right-hand helm, cockpit, canopy and speakers, stern lounge and swim platform. Four seats: front-right driver, front-left passenger and two rear passengers. Bow headlamps; no rear-view mirror. Drives on water and lava; seated riders resist fire. Shores stop it; on land it can only reverse                                                                                                                                                                                                                                                                                                                                                                          | [Controls and details](docs/vehicles/sportsboat.md) |
| **Camper**      | Drives, flies, and dives like the SUV, with a long body and a facing dinette                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | [Controls and details](docs/vehicles/camper.md)     |
| **Bulldozer**   | Pivots, hops, flies, and dives; with its blade lowered it clears hills and flight tunnels, and raised it climbs steps; Wide Blade doubles the cut and ram width, Road Paver lays the block in the selected slot behind it, and its cab monitor shows UP/DOWN, NORM/WIDE, or OFF/ON for the held switch, and the Build Wand selects and fills on foot or while riding, offers Copy and Cut in the shape menu (with a height step on a horizontal rectangle) that take everything in the box, including chest contents, signs, and animals ([ADR 0243](docs/adr/0243-copy-the-build-wand-box-as-an-engine-structure.md), Proposed), and starts repeated gaze-aimed pasting after Copy ([ADR 0203](docs/adr/0203-build-wand-paste-aiming.md), Proposed). | [Controls and details](docs/vehicles/bulldozer.md)  |
| **Scooter**     | Classic two-seat scooter: drives on the ground and across the water surface at the SUV's speed, never dives, leans and steers into turns, stands on its centre stand when empty, and flies with its wheels laid flat like hover discs; riders hold the handlebar and lean with it                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | [Controls and details](docs/vehicles/scooter.md)    |

The SUV, sports boat, and camper each seat 4; the scooter seats 2; the bulldozer seats 1. The SUV, sports boat, scooter, and bulldozer can be repainted with any of the 16 dyes, while the camper stays khaki. All five light the way with a headlight switch item. Each can be placed from its item and broken back into it. Each player keeps at most 10 SUVs, 1 sports boat, 1 camper, 10 scooters, and 1 bulldozer: placing one more removes that player's oldest of that kind.

## Items

Items other than vehicles, such as the 20 pieces of camping gear made to decorate a parked camper, the Building Tools group (Selection Wand, Paste Rotate, Paste Place, Structure Placer, Build Undo, Spawn Glass, Blade Up/Down, Wide Blade, Road Paver, Warp Tool, and Warp Block), are listed in [the item groups](docs/items/README.md).

## Installing

Download `yasuflatland-ride-<version>.mcaddon` from the [latest release](https://github.com/yasuflatland-lf/yasuflatland-ride-minecraft/releases/latest) and open it on your device; on iPad, follow [these steps](docs/installing-on-ipad.md). Turn on **Yasuflatland Ride** under a world's Behavior Packs; no experiments are needed. Players who join a server that already has the packs do not need to install anything: the server sends the Resource Pack when they join, so accept the download prompt. To play on a Realm, upload a world that has the packs turned on, as described in [Installing on a Realm](docs/installing-on-a-realm.md).

Upgrading from MyCar 0.5.0 or earlier? Read [the upgrade notes](docs/upgrading.md) first.

## Structure Pack Maker

[Open Structure Pack Maker](https://yasuflatland-lf.github.io/yasuflatland-ride-minecraft/) to turn `.mcstructure` files into a single `.mcpack` for the Structure Placer. The Structure Placer lists the structures of enabled packs, so you can choose them without typing their names. See the [Structure Pack Maker guide](docs/structure-pack-maker.md).

## Design

Design decisions are recorded as ADRs in [`docs/adr`](docs/adr/README.md). Highlights:

- Movement is script-driven: the script sets the vehicle's velocity every tick ([0002](docs/adr/0002-script-driven-vehicle-movement.md))
- Touch joystick input is scaled so pushing it halfway forward gives full throttle, matching keyboard players, and a stick held sideways turns the vehicle slowly forward instead of reversing ([0018](docs/adr/0018-sideways-stick-creeps-forward.md))
- Code is split into domain, application, and infrastructure layers so the driving logic does not depend on `@minecraft/server` ([0012](docs/adr/0012-ddd-layered-architecture.md))

## Development

Node and pnpm versions are pinned in `mise.toml`. Install [mise](https://mise.jdx.dev/), then run:

```sh
mise install
pnpm install
pnpm lint            # format and lint check with Biome
pnpm test            # unit tests, property-based tests, and the layer dependency check
pnpm build           # bundle the TypeScript into the Behavior Pack
pnpm package         # package dist/yasuflatland-ride-<version>.mcaddon with build-tool test hooks disabled (run after build)
pnpm generate        # produce ignored pack build outputs when missing or stale
pnpm model           # generate the vehicle models and textures, the camping gear block models and atlas, the README and item previews, and pack icons
pnpm model:check     # check previews and pack icons against freshly generated packs
pnpm server:up       # start the dev BDS in Docker
pnpm server:restart  # restart it under a new dev-only Resource Pack version
pnpm test:game       # run impacted in-game scenarios in 4 lanes locally by default
```

Generated pack build outputs are ignored and never committed. Build and tests run `pnpm generate` automatically. Commit generator source changes and the renderer outputs marked `tracked: true` in `tools/generators.json` (README previews, rendered item icons, and the three pack icons). Run `pnpm model` after a design change to refresh those committed images.

Local in-game runs select only impacted scenarios. `GAME_TEST_MANUAL=1` also enables the scenarios that need a person to place an item frame with a diamond and hang a painting; they are skipped by default. `GAME_TEST_ALL=1` selects the whole suite subject to this manual setup gate, and `GAME_TEST_LANES=1` runs serially. `GAME_TEST_FEATURES=<tags>` selects comma-separated feature tags, and `GAME_TEST_BASE=<ref>` overrides the merge base used for impact selection. `GAME_TEST_AT=<0..7>` runs inside one lane for converting scenarios and defaults to serial execution.

CI runs the Biome check, the README preview and pack icon check, type checking, tests, the build, and packaging on every pull request. In-game CI runs every scenario that needs no player in 4 serial shards plus one 4-lane job; scenarios that need a connected player run only locally.

The dev world starts fresh as `yasuflatland-ride-dev`. The world from before the rename can be deleted by hand; its path is recorded in [ADR 0047](docs/adr/0047-rename-to-yasuflatland-ride.md). Before your first `pnpm server:up` after the rename, remove the dev container from before the rename once, since it still holds the server ports: find its name with `docker ps -a`, then run `docker rm -f <name>`.

After the stack merges, the owner will rename the GitHub repository to `yasuflatland-ride-minecraft` and check the Codecov badge. The links above use that destination.

The manual test checklist is in [`docs/manual-test.md`](docs/manual-test.md), and releasing is described in [`docs/releasing.md`](docs/releasing.md).

## License

[MIT](LICENSE)
