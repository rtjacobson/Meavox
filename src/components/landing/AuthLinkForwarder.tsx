"use client";

import { useEffect } from "react";

/**
 * Sign-in and confirmation emails that point at the marketing domain would otherwise
 * lose their tokens here. Send them on to the web app, which can read them.
 */
export default function AuthLinkForwarder() {
  useEffect(() => {
    const { hostname, search, hash } = window.location;
    if (hostname !== "meavoxapp.com" && hostname !== "www.meavoxapp.com") return;
    const isAuth =
      /[#&](access_token|error_code|error_description)=/.test(hash) ||
      /[?&](code|token_hash|error_code)=/.test(search);
    if (isAuth) window.location.replace(`https://app.meavoxapp.com/${search}${hash}`);
  }, []);
  return null;
}
