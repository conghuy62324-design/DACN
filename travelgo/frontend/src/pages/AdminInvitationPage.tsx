import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {AdminTeamService} from '../services/adminTeamService';

export const AdminInvitationPage:React.FC=()=>{
  const {user}=useAuth();
  const [token,setToken]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const value=new URLSearchParams(window.location.hash.slice(1)).get('invite')||'';
    setToken(value);
    // Keep the one-time token out of subsequent browser history and request URLs.
    if(value)window.history.replaceState(null,'',window.location.pathname);
  },[]);
  const accept=async()=>{setBusy(true);setStatus('');try{await AdminTeamService.accept(token);
    setToken('');setStatus('Đã nhận lời mời. Vui lòng đăng xuất và đăng nhập lại để dùng quyền mới.');
  }catch{setStatus('Lời mời không hợp lệ, hết hạn hoặc không khớp email đã xác minh.');}finally{setBusy(false);}};
  return <main className="mx-auto max-w-xl space-y-4 p-6"><h1 className="text-2xl font-semibold">Lời mời quản trị TravelGo</h1>
    {!user?<p>Hãy đăng ký hoặc đăng nhập và hoàn tất OTP bằng đúng email nhận lời mời, rồi mở lại liên kết trong email. <Link className="underline" to="/login">Đăng nhập</Link></p>:
      <p>Tài khoản hiện tại: <strong>{user.email}</strong>. Lời mời chỉ được nhận bởi đúng email đã xác minh.</p>}
    {user&&token&&<button disabled={busy} onClick={()=>void accept()} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Nhận lời mời</button>}
    {!token&&!status&&<p>Không có mã lời mời trong liên kết. Hãy mở liên kết mới nhất trong email.</p>}
    {status&&<p role="status" className="rounded border p-3">{status}</p>}
  </main>;
};
