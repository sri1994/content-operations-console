import { TestBed } from '@angular/core/testing';
import { UserRole } from '@ops/shared/domain';
import { CurrentUserStore } from './current-user.store';

describe('CurrentUserStore', () => {
  let store: CurrentUserStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(CurrentUserStore);
  });

  it('defaults to the least privileged role', () => {
    expect(store.role()).toBe('EDITOR');
  });

  it('updates the role signal', () => {
    store.setRole('ADMIN');
    expect(store.role()).toBe('ADMIN');
  });

  it('ignores an unknown role at runtime', () => {
    store.setRole('SENIOR_EDITOR');
    store.setRole('GUEST' as UserRole);
    expect(store.role()).toBe('SENIOR_EDITOR');
  });

  it('is a single shared instance', () => {
    expect(TestBed.inject(CurrentUserStore)).toBe(store);
  });
});
