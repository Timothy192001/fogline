// Decompress a meshopt GLB into a plain one (numpy tools such as rocketbox.py read it). node plain.mjs in.glb out.glb
const B = new URL('../blight/node_modules/', import.meta.url).pathname
const { NodeIO } = await import(B + '@gltf-transform/core/dist/index.js')
const { ALL_EXTENSIONS, EXTMeshoptCompression } = await import(B + '@gltf-transform/extensions/dist/index.js')
const { MeshoptDecoder } = await import(B + 'meshoptimizer/index.js')
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const d = await io.read(process.argv[2])
for (const e of d.getRoot().listExtensionsUsed()) if (e instanceof EXTMeshoptCompression || e.extensionName.includes('quantiz')) e.dispose()
await io.write(process.argv[3], d)
