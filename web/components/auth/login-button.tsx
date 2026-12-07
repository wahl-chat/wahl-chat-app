'use client';

import { useAnonymousAuth } from '@/components/anonymous-auth';
import { type UserDetails, getUserDetailsFromUser } from '@/lib/utils';
import { useState } from 'react';
import LoginDialog from './login-dialog';
import type { LoginPurpose } from './login-form';
import UserDialog from './user-dialog';

type Props = {
  userDialogAsChild?: boolean;
  noUserChildren?: React.ReactNode;
  userChildren?: React.ReactNode;
  userDetails?: UserDetails;
  purpose?: LoginPurpose;
};

function LoginButton({
  noUserChildren,
  userChildren,
  userDetails,
  userDialogAsChild,
  purpose,
}: Props) {
  const { user } = useAnonymousAuth();
  const [isOpen, setIsOpen] = useState(false);

  const clientUserDetails = user ? getUserDetailsFromUser(user) : undefined;

  const hasUser = clientUserDetails
    ? !clientUserDetails.isAnonymous
    : userDetails
      ? !userDetails.isAnonymous
      : false;

  if (hasUser && !isOpen) {
    if (!userChildren) {
      return null;
    }

    return (
      <UserDialog
        details={userDetails ?? clientUserDetails}
        asChild={userDialogAsChild}
      >
        {userChildren}
      </UserDialog>
    );
  }

  return (
    <LoginDialog
      open={isOpen}
      onOpenChange={setIsOpen}
      purpose={purpose}
      trigger={noUserChildren}
    />
  );
}

export default LoginButton;
