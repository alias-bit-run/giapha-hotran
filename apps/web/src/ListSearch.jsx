import React from "react";
import { Icon } from "./HeritageIcon.jsx";

export function ListSearch({label,value,update,action,actionLabel,create}){
  return <div className="list-search">
    <label><Icon small>search</Icon>
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={e=>update(e.target.value)}/>
    </label>
    {create&&<button className="button primary" aria-label={actionLabel} onClick={create}>＋ {action}</button>}
  </div>;
}
