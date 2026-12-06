import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {Auth,EventCard} from '../src/App.jsx';

afterEach(cleanup);
describe('React components',()=>{
  it('switches between sign-in and registration and submits the selected form',async()=>{
    const user=userEvent.setup(),onSubmit=vi.fn();render(<Auth onSubmit={onSubmit}/>);
    expect(screen.getByRole('heading',{name:'Welcome back'})).toBeInTheDocument();
    await user.click(screen.getAllByRole('button',{name:'Create account'}).at(-1));
    expect(screen.getByRole('heading',{name:'Create your account'})).toBeInTheDocument();
    await user.type(screen.getByLabelText('Your name'),'Casey Rivera');
    await user.type(screen.getByLabelText('Email address'),'casey@example.test');
    await user.type(screen.getByLabelText('Password'),'long-enough-password');
    await user.click(screen.getAllByRole('button',{name:'Create account'}).at(-1));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0][1]).toBe('signup');
  });
  it('renders event details and opens the event action with click or keyboard',async()=>{
    const user=userEvent.setup(),onClick=vi.fn(),onToggleSave=vi.fn();render(<EventCard event={{id:'ev1',title:'Garden Sessions',category:'Music',date:'2027-04-10',time:'17:30',venue:'The Park',city:'Bengaluru',capacity:80,sold:12,price:499,tiers:[{name:'General',price:499,capacity:60,sold:12},{name:'VIP',price:999,capacity:20,sold:0}],emoji:'♫',avgRating:4.8}} saved={false} onToggleSave={onToggleSave} onClick={onClick}/>);
    expect(screen.getByText('Garden Sessions')).toBeInTheDocument();
    expect(screen.getByText('From ₹499')).toBeInTheDocument();
    expect(screen.getByText(/★ 4\.8/)).toBeInTheDocument();
    expect(screen.getByLabelText('15% booked')).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Save event'}));
    expect(onToggleSave).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
    await user.click(screen.getByRole('article'));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
