import React from 'react';

/** Dải thương hiệu ở đầu mọi modal: logo + tên phòng khám */
const ModalBrand = ({ className = '' }) => (
  <div className={`modal-brand ${className}`} aria-hidden="true">
    <img src={`${process.env.PUBLIC_URL}/icons/icon-192.png`} alt="" width="28" height="28" />
    <span className="modal-brand-text">
      <b>THCT CLINIC</b>
      <small>Chăm sóc sức khoẻ thông minh</small>
    </span>
  </div>
);

export default ModalBrand;
