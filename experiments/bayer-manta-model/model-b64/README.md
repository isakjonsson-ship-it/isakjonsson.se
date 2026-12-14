# Manta model (base64 parts)

The binary GLB file is stored here split into base64 text chunks, because the upload tool only accepts text.

To rebuild the model:

1. Concatenate the parts in order:

   ```sh
   cat part-00.b64 part-01.b64 part-02.b64 part-03.b64 part-04.b64 part-05.b64 part-06.b64 part-07.b64 | base64 -d > manta-ray-feeding.glb
   ```

2. Verify:

   - Expected file: `manta-ray-feeding.glb`
   - Expected size: 5,620,680 bytes
   - Expected sha256: `fb6c67b13650abe26a50f5ecec1379376f703f133bcb40c867f4e3a2e241e6c1`

   ```sh
   sha256sum manta-ray-feeding.glb
   ```

Parts: 8 (part-00 to part-07), 1,000,000 bytes each except part-07 (494,240 bytes).

Model: "Model 84A – Manta Ray Feeding" by DigitalLife3D, licence CC-BY-NC. Credit the creator.
