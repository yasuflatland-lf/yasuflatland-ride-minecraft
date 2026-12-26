# Structure Pack Maker

Back to the [README](../README.md).

[Open Structure Pack Maker](https://yasuflatland-lf.github.io/yasuflatland-ride-minecraft/) to make a Behavior Pack from Minecraft Bedrock `.mcstructure` files. Your files stay in your browser. Nothing is uploaded, and the page starts empty each time you visit it.

## Get structure files

An existing `.mcpack` is a ZIP archive. Make a copy, rename it to end in `.zip`, and extract it. Look in the `structures/` folder and its subfolders for `.mcstructure` files. You are responsible for having the right to use the structures.

## Make a pack

1. Select **Choose files** or drop the `.mcstructure` files onto the page. A pack holds 1 to 100 structures, up to 32 MB per file and 128 MB in total.
2. Edit the suggested names in the **Name** column. Each name must be unique and use 1 to 64 lowercase letters, digits, underscores or hyphens. Use **Remove** to take out a file. The page shows each structure's dimensions and warns when they exceed 64 x 384 x 64 blocks (width, height, depth), because Minecraft may refuse it.
3. Enter a **Pack name** of up to 32 characters. Start with a lowercase letter, then use lowercase letters, digits or underscores. The reserved names are `minecraft`, `mystructure`, `yasu_build`, `yasu_ride` and `yasu_ride_test`.
4. Fix any errors, then select **Download pack**. Save the versioned `.mcpack` file and note the identifiers shown under the structure names, such as `house_pack:cabin`.

## Import and place structures

On iPad, open the downloaded `.mcpack` from the Files app with **Share → Minecraft**. See [Installing on iPad](installing-on-ipad.md) for help opening packs. If iOS changes the extension to `.zip`, rename it back to `.mcpack` before opening it. Under **Behavior Packs → Available** in your world's settings, activate the pack alongside Yasuflatland Ride.

To use the pack on a Realm, the Realm owner imports and activates it alongside Yasuflatland Ride in a local world, then uploads that world to the Realm. Follow [Installing on a Realm](installing-on-a-realm.md).

In the world, hold the Structure Placer and press it on a block or in air (right-click on PC, tap a block or long press in air on iPad) to open the picker. Select `Pack: <name>` for your pack, then choose your structure from the list (or select **Back** to return to the pack list). If it is missing, for example because your version of Yasuflatland Ride does not list announced structures, choose **Type a name** and enter the full identifier shown on the page.

If the placer remembers the structure's front, an outline appears right away. Otherwise the action bar shows "Reading..." and you see no preview until the placer finishes reading. After reading, the translucent building appears in front of you with a yellow line on the ground along the front. Large buildings that exceed the shared limit of 1,700 shown blocks get just the outline. The preview stays put as you walk. Tap any block to move it in front of you again. Press the air to open the menu, use **Rotate 90°** if needed and choose **Place here** to build it. See [Placing a structure](items/building-tools.md#placing-a-structure) for the full controls.

## Update a pack

Select the complete set of structure files you want in the updated pack, including any unchanged files. Use the same pack name and keep the names of structures whose identifiers you want to preserve. Download a new `.mcpack`. The download alone does not replace the installed pack. Remove the older pack in Minecraft before importing and activating the new one. For a Realm, download the latest world from the Realm first, apply the update to that copy, then upload it again.

Import and re-import on iPad and use on a Realm are still unverified.
