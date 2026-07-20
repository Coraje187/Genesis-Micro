const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');

// Generate 512x512 PNG icon using canvas QR code generator with high contrast dark violet theme
async function createIcons() {
  const publicDir = path.join(__dirname, 'public');
  
  // Use QRCode canvas generator to output a crisp high-tech 512x512 PNG icon badge
  const icon512Data = await QRCode.toDataURL('GENESIS MICRO TABLET DECK', {
    width: 512,
    margin: 4,
    color: {
      dark: '#a855f7',
      light: '#101018'
    }
  });

  const icon192Data = await QRCode.toDataURL('GENESIS MICRO TABLET DECK', {
    width: 192,
    margin: 3,
    color: {
      dark: '#06b6d4',
      light: '#101018'
    }
  });

  fs.writeFileSync(path.join(publicDir, 'icon-512.png'), Buffer.from(icon512Data.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(publicDir, 'icon-192.png'), Buffer.from(icon192Data.split(',')[1], 'base64'));
  console.log('App icons generated successfully!');
}

createIcons().catch(console.error);
