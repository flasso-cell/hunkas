# The Hunka Hunkas · Repertorio

Web para que el grupo gestione sus canciones: estado de cada una, quién se la sabe, tono, voz, notas y enlaces a tabulados.

## Cómo funciona

- Esta web es pública, pero no contiene los datos del grupo. Los datos están en `repertorio.json`, dentro del repositorio privado `hunkas-datos`.
- El grupo entra con un enlace que lleva una clave de GitHub (`#clave=…`). La clave se queda en cada dispositivo; no se guarda en este repositorio. **No la subas nunca aquí.**
- Cada cambio es un commit en `hunkas-datos`, con el nombre de quien lo hizo. Desde su historial se recupera cualquier versión anterior.
- Si dos personas editan a la vez, solo se mezclan los campos que ha tocado cada una. Sin conexión, los cambios esperan en el dispositivo.

## La clave

Token *fine-grained* con acceso solo a `hunkas-datos` y permiso *Contents: Read and write*. Quien la tenga puede leer y cambiar el repertorio, y nada más. Para echar a alguien o si se filtra: se borra el token, se crea otro y se reparte el enlace nuevo.

## Desarrollo

Sin compilación. `python3 -m http.server` y abrir `http://localhost:8000`. Pruebas: `node --test`.
