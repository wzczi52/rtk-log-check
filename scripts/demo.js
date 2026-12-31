'use strict';
const { checksum } = require('../src/analyzer.js');

// Entirely fictional replay. No captured field coordinates or device IDs.
function demo() {
  const lines = [];
  function emit(body, corrupt = false) {
    const sum = checksum(body);
    lines.push('$' + body + '*' + (corrupt ? (sum === '00' ? '01' : '00') : sum));
  }
  for (let i = 0; i < 120; i++) {
    const s = i + (i >= 78 ? 5 : 0);
    const t = '08' + String(Math.floor(s / 60)).padStart(2, '0') +
      String(s % 60).padStart(2, '0') + '.00';
    const q = i < 4 ? 1 : i < 9 || (i >= 42 && i < 48) || (i >= 81 && i < 86) ? 5 :
      (i >= 78 && i < 81) ? 0 : 4;
    const pos = q ? '0100.0000,N,00200.0000,E' : ',,,';
    const age = q === 4 ? '0.8' : i === 45 ? '8.2' : q === 5 ? '2.1' : '';
    const sv = q === 4 ? '22' : q ? '12' : '00';
    const hdop = q ? (i === 43 ? '2.7' : '0.9') : '';
    emit(['GNGGA', t, pos, q, sv, hdop, q ? '15.0' : '', 'M', '', 'M', age, ''].join(','));
    if (i % 10 === 0) {
      emit(['GNRMC', t, q ? 'A' : 'V', pos, '0.0', '', '010126', '', '', q ? 'A' : 'N'].join(','));
      emit('GNGST,' + t + ',0.5,0.03,0.02,0.0,0.012,0.016,0.025');
    }
    if (i === 65) emit('GNGGA,' + t + ',' + pos + ',4,22,0.7,15,M,,M,1,', true);
  }
  return lines.join('\r\n') + '\r\n';
}
module.exports = demo;
