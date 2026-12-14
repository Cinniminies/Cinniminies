-- La cinta "Edición Navidad" se sacó de la portada (temporada/navidad.js ya no la arma): la fila solo quedaría
-- en /admin → Web como un texto que no se ve en ningún lado.
delete from contenido_web where clave = 'navidad.cinta';
