function thumbnailSources(item, large) {
  const id = encodeURIComponent(item.id.toLowerCase());
  const assembly = encodeURIComponent(item.assembly || '1');
  const size = large ? '800x800' : '200x200';
  const pdbe = `https://www.ebi.ac.uk/pdbe/static/entry/${id}`;
  const sources = [];
  if (!item.remote) sources.push({ url: `/thumbs/${encodeURIComponent(item.id)}.png` });
  sources.push(
    { url: `https://cdn.rcsb.org/images/structures/pdb/${id}_assembly-${assembly}.jpeg`, whiteBackground: true },
    { url: `${pdbe}_assembly_${assembly}_chain_front_image-${size}.png` }
  );
  if (!item.assembly) sources.push({ url: `${pdbe}_deposited_chain_front_image-${size}.png` });
  return sources;
}

// Register both handlers before assigning src, including for a warm browser cache.
// The loading preview reuses its image element as the user changes structures.
export function loadThumbnail(img, item) {
  const box = img.closest('.thumbnail');
  const sources = thumbnailSources(item, !box);
  let next = 0;
  box?.classList.remove('ready', 'failed');
  img.style.visibility = 'hidden';

  function trySource() {
    const source = sources[next++];
    if (source) {
      (box || img).classList.toggle('remote', !!source.whiteBackground);
      img.src = source.url;
    } else {
      box?.classList.add('failed');
      img.onload = img.onerror = null;
    }
  }
  img.onerror = trySource;
  img.onload = () => {
    img.style.visibility = '';
    box?.classList.add('ready');
    img.onload = img.onerror = null;
  };
  trySource();
}
