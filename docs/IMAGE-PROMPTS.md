# AI-generated pictures for Discover

The app shows seven generic pictures (one per kind of card). Put the files in `feed/img/` **with exactly these names**. Nothing else needs editing: the next "Refresh Discover feed" run finds them by name, and the app shows them within hours with the label "Illustration generated with AI". If a picture is missing or fails to load, the drawn artwork shows instead.

Steps: generate the picture, rename it, upload it into the `feed/img` folder on GitHub, then run Actions > Refresh Discover feed once (or wait up to 6 hours). The run summary lists any picture it could not use.

| Key | File | What it shows |
|---|---|---|
| car | img/car.jpg | a generic hatchback |
| suv | img/suv.jpg | a generic SUV |
| carEv | img/carEv.jpg | a generic electric hatchback charging |
| bike | img/bike.jpg | a generic commuter motorcycle |
| scooter | img/scooter.jpg | a generic scooter |
| scooterEv | img/scooterEv.jpg | a generic electric scooter |
| shield | img/shield.jpg | an insurance shield on a road |

## Prompt template (change the vehicle each time)
"Clean modern illustration of a [generic hatchback car], side view, soft indigo and cyan color palette, simple background with soft shapes, wide 16:9 composition, **no brand logos, no text, no number plates, no people, generic unbranded design**."

Keep the same style words for all seven so they look like a set.

## Format
JPG, 1200 x 675 pixels, under 150 KB each (compress them; the feed is downloaded on mobile data).

## Rules
- Use generic, unbranded vehicles. Do not ask for a specific model or brand: AI pictures of a named model can be wrong and may copy logos or designs.
- No logos, number plates, real people or faces, or copyrighted characters.
- The app labels them as AI illustrations. Never present them as photos of the real car.
- Check the terms of the tool you use. Some free plans limit commercial use, and the copyright status of AI-made images differs between countries and tools. Keep a note of the tool, the date and the prompt for each picture.
- If you prefer, use pictures you drew or photographed yourself, or openly licensed ones with the credit shown (see the earlier advice on photo licences).
