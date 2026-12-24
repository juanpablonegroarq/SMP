// Localidades de la app. Para sumar una, agregá una línea:
// En Brasil, sumá al final el código IBGE del municipio: con él se busca la estación del INMET más cercana.
// id (sin espacios ni acentos, va en el enlace), nombre, zona, latitud, longitud.
const LOCALIDADES = [
  ["centro", "Centro", "CABA", -34.6037, -58.3816],
  ["palermo", "Palermo", "CABA", -34.5780, -58.4265],
  ["caballito", "Caballito", "CABA", -34.6190, -58.4430],
  ["villa-urquiza", "Villa Urquiza", "CABA", -34.5735, -58.4880],
  ["vicente-lopez", "Vicente López", "Zona norte", -34.5270, -58.4790],
  ["san-isidro", "San Isidro", "Zona norte", -34.4708, -58.5286],
  ["tigre", "Tigre", "Zona norte", -34.4260, -58.5796],
  ["escobar", "Escobar", "Zona norte", -34.3490, -58.7950],
  ["pilar", "Pilar", "Zona norte", -34.4587, -58.9142],
  ["san-miguel", "San Miguel", "Zona norte", -34.5430, -58.7120],
  ["san-martin", "San Martín", "Zona oeste", -34.5750, -58.5370],
  ["moron", "Morón", "Zona oeste", -34.6534, -58.6198],
  ["san-justo", "San Justo", "Zona oeste", -34.6815, -58.5590],
  ["merlo", "Merlo", "Zona oeste", -34.6653, -58.7290],
  ["moreno", "Moreno", "Zona oeste", -34.6340, -58.7910],
  ["avellaneda", "Avellaneda", "Zona sur", -34.6625, -58.3650],
  ["lanus", "Lanús", "Zona sur", -34.7000, -58.3920],
  ["lomas-de-zamora", "Lomas de Zamora", "Zona sur", -34.7609, -58.4060],
  ["quilmes", "Quilmes", "Zona sur", -34.7203, -58.2546],
  ["florencio-varela", "Florencio Varela", "Zona sur", -34.8050, -58.2760],
  ["ezeiza", "Ezeiza", "Zona sur", -34.8540, -58.5230],
  ["la-plata", "La Plata", "Zona sur", -34.9215, -57.9545],
  ["brandsen", "Brandsen", "Zona sur", -35.1684, -58.2343],
  ["villa-la-angostura", "Villa La Angostura", "Patagonia", -40.7617, -71.6463],
  ["pipa", "Pipa", "Brasil", -6.2303, -35.0464, "2414209"]
].map(([id, nombre, zona, lat, lon, ibge]) => ({ id, nombre, zona, lat, lon, ibge }));
